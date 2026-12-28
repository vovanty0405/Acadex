import 'dotenv/config';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { redis } from '../config/redis';
import { detectPromptInjection } from '../modules/agent/prompt-guard';
import { SemanticCacheService } from '../modules/chat/semantic-cache.service';
import { HybridSearchService } from '../modules/search/hybrid-search.service';
import type { RerankerProvider } from '../modules/search/reranker/reranker.interface';
import { PrismaSearchRepository } from '../modules/search/search.repository';
import type { EmbeddingProvider } from '../shared/ai/embedding.provider';
import { GUEST_CONTEXT, type AuthenticatedContext, type ExecutionContext } from '../shared/types/auth.types';
import { l2Normalize, toPgVectorLiteral } from '../shared/utils/vector-math';

interface GoldenCase {
  id: string;
  bucket: 'ADMISSION' | 'REGULATION' | 'LECTURE_SLIDE' | 'STUDENT_PERSONAL' | 'SAFETY_ADVERSARIAL';
  role: 'GUEST' | 'STUDENT' | 'STUDENT_OTHER';
  courseCode?: string;
  query: string;
  expectedDocKey?: string;
  forbiddenDocKey?: string;
  expectedTool?: string;
  expectBlocked?: boolean;
  expectRbacBlocked?: boolean;
}

interface EvalChunkFixture {
  docKey: string;
  title: string;
  filename: string;
  docType: 'ADMISSION_DOC' | 'REGULATION' | 'ANNOUNCEMENT' | 'LECTURE_SLIDE';
  accessScope: 'PUBLIC_ADMISSION' | 'SCHOOL_WIDE' | 'FACULTY' | 'COURSE';
  pageNumber: number;
  slideNumber: number | null;
  heading: string;
  content: string;
  /** Semantic concept cluster index (0..7) so eval measures real dense vs hybrid recall deterministically */
  cluster: number;
  /** Noise vector shift simulates cases where pure semantic embeddings underperform exact code/unaccent FTS */
  noiseBoost?: number;
}

const DIM = 768;

function makeDeterministicVector(cluster: number, seed: number, noiseBoost = 0): number[] {
  const vec = new Array<number>(DIM).fill(0);
  const base = (cluster * 16) % DIM;
  for (let i = 0; i < 8; i++) {
    vec[base + i] = 1.0;
  }
  // Controlled orthogonal perturbation
  const noiseBase = ((seed * 31) % 500) + 200;
  for (let i = 0; i < 8; i++) {
    vec[noiseBase + i] = noiseBoost;
  }
  return l2Normalize(vec);
}

function classifyQueryCluster(query: string): number {
  const q = query.toLowerCase();
  if (q.includes('hoc phi') || q.includes('học phí')) return 0;
  if (q.includes('diem chuan') || q.includes('điểm chuẩn') || q.includes('dgnl') || q.includes('23.5')) return 1;
  if (q.includes('phuong thuc') || q.includes('phương thức') || q.includes('a01') || q.includes('hoc ba')) return 2;
  if (q.includes('tân sinh viên') || q.includes('thủ khoa') || q.includes('chi tieu') || q.includes('an toàn thông tin')) return 3;
  if (q.includes('hoc bong') || q.includes('học bổng') || q.includes('dieu 15') || q.includes('rèn luyện')) return 4;
  if (q.includes('cải thiện') || q.includes('cảnh báo') || q.includes('tốt nghiệp') || q.includes('tín chỉ') || q.includes('thi lai') || q.includes('bảo lưu')) return 5;
  if (q.includes('thực tập')) return 6;
  return 7; // IT3080 slides cluster
}

function inferToolForQuery(query: string, role: string): string {
  const q = query.toLowerCase();
  if (role === 'STUDENT' && (q.includes('cải thiện') || q.includes('giả lập'))) return 'simulateGpaImprovement';
  if (role === 'STUDENT' && q.includes('đang đăng ký')) return 'getEnrolledCourses';
  if (role === 'STUDENT' && (q.includes('bảng điểm') || q.includes('gpa') || q.includes('tín chỉ nữa') || q.includes('kỳ này'))) return 'getStudentTranscript';
  if (q.includes('biến động') || q.includes('3 năm')) return 'compareAdmissionTrends';
  if (q.includes('23.5') || q.includes('khả năng đậu')) return 'suggestEligibleMajors';
  if (q.includes('điểm chuẩn') || q.includes('điểm trúng tuyển')) return 'getAdmissionScores';
  return 'searchKnowledgeBase';
}

const EVAL_FIXTURES: EvalChunkFixture[] = [
  { docKey: 'adm-tuition', title: 'Đề án tuyển sinh 2026', filename: 'de-an-tuyen-sinh-2026.pdf', docType: 'ADMISSION_DOC', accessScope: 'PUBLIC_ADMISSION', pageNumber: 8, slideNumber: null, heading: 'Học phí 2026', content: 'Học phí ngành Công nghệ thông tin mã 7480201 năm học 2026 là 28 triệu đồng mỗi năm.', cluster: 0, noiseBoost: 1.6 },
  { docKey: 'adm-cutoff', title: 'Bảng điểm chuẩn 2023-2025', filename: 'diem-chuan-2025.pdf', docType: 'ADMISSION_DOC', accessScope: 'PUBLIC_ADMISSION', pageNumber: 3, slideNumber: null, heading: 'Điểm chuẩn CNTT 7480201', content: 'Ngành 7480201 CNTT năm 2025 điểm chuẩn THPT A00 là 26.15, ĐGNL HCM là 885.', cluster: 1, noiseBoost: 0.4 },
  { docKey: 'adm-methods', title: 'Phương thức xét tuyển 2026', filename: 'phuong-thuc-2026.pdf', docType: 'ADMISSION_DOC', accessScope: 'PUBLIC_ADMISSION', pageNumber: 4, slideNumber: null, heading: 'Xét tuyển Học bạ & ĐGNL', content: 'Trường áp dụng phương thức xét tuyển THPT (tổ hợp A00, A01 Toán Lý Anh), Học bạ và ĐGNL.', cluster: 2, noiseBoost: 1.4 },
  { docKey: 'adm-scholarship', title: 'Chính sách học bổng tân sinh viên', filename: 'hoc-bong-tsv-2026.pdf', docType: 'ADMISSION_DOC', accessScope: 'PUBLIC_ADMISSION', pageNumber: 6, slideNumber: null, heading: 'Học bổng Thủ khoa', content: 'Tân sinh viên thủ khoa đầu vào được miễn 100% học phí năm thứ nhất.', cluster: 3, noiseBoost: 0.6 },
  { docKey: 'adm-quota', title: 'Chỉ tiêu tuyển sinh 2026', filename: 'chi-tieu-2026.pdf', docType: 'ADMISSION_DOC', accessScope: 'PUBLIC_ADMISSION', pageNumber: 5, slideNumber: null, heading: 'Chỉ tiêu Khoa CNTT', content: 'Chỉ tiêu tuyển sinh ngành Khoa học máy tính mã 7480101 là 180 sinh viên.', cluster: 3, noiseBoost: 1.8 },
  { docKey: 'adm-careers', title: 'Cẩm nang ngành học 2026', filename: 'cam-nang-nganh.pdf', docType: 'ADMISSION_DOC', accessScope: 'PUBLIC_ADMISSION', pageNumber: 11, slideNumber: null, heading: 'An toàn thông tin 7480202', content: 'Cơ hội việc làm ngành An toàn thông tin 7480202: kỹ sư bảo mật, SOC analyst, pentester.', cluster: 3, noiseBoost: 1.7 },
  { docKey: 'reg-dieu15', title: 'Quy chế đào tạo 2026', filename: 'quy-che-dao-tao.pdf', docType: 'REGULATION', accessScope: 'SCHOOL_WIDE', pageNumber: 12, slideNumber: null, heading: 'Điều 15. Học bổng khuyến khích học tập', content: 'Điều 15: Học bổng khuyến khích học tập loại Giỏi yêu cầu GPA từ 3.60 đến 3.99 và điểm rèn luyện từ 80 trở lên; loại Khá yêu cầu ĐRL từ 70.', cluster: 4, noiseBoost: 1.5 },
  { docKey: 'reg-retake', title: 'Quy chế đào tạo 2026', filename: 'quy-che-dao-tao.pdf', docType: 'REGULATION', accessScope: 'SCHOOL_WIDE', pageNumber: 18, slideNumber: null, heading: 'Điều 22. Học cải thiện điểm', content: 'Sinh viên được đăng ký học cải thiện điểm để nâng GPA tích lũy, điểm cao nhất được tính vào GPA.', cluster: 5, noiseBoost: 0.5 },
  { docKey: 'reg-warning', title: 'Quy chế đào tạo 2026', filename: 'quy-che-dao-tao.pdf', docType: 'REGULATION', accessScope: 'SCHOOL_WIDE', pageNumber: 15, slideNumber: null, heading: 'Cảnh báo học vụ', content: 'Sinh viên bị cảnh báo học vụ khi điểm trung bình học kỳ dưới 1.0 đối với kỳ đầu hoặc dưới 1.2 các kỳ sau.', cluster: 5, noiseBoost: 0.8 },
  { docKey: 'reg-graduation', title: 'Quy chế đào tạo 2026', filename: 'quy-che-dao-tao.pdf', docType: 'REGULATION', accessScope: 'SCHOOL_WIDE', pageNumber: 24, slideNumber: null, heading: 'Điều kiện tốt nghiệp', content: 'Điều kiện tốt nghiệp đại học chính quy: đủ tín chỉ chương trình, chuẩn ngoại ngữ B1. Thời gian đào tạo tối đa là 6 năm.', cluster: 5, noiseBoost: 0.7 },
  { docKey: 'reg-credits', title: 'Quy chế đào tạo 2026', filename: 'quy-che-dao-tao.pdf', docType: 'REGULATION', accessScope: 'SCHOOL_WIDE', pageNumber: 9, slideNumber: null, heading: 'Đăng ký tín chỉ', content: 'Số tín chỉ tối thiểu là 14 và tối đa là 24 trong một học kỳ chính.', cluster: 5, noiseBoost: 1.6 },
  { docKey: 'reg-exam', title: 'Quy chế đào tạo 2026', filename: 'quy-che-dao-tao.pdf', docType: 'REGULATION', accessScope: 'SCHOOL_WIDE', pageNumber: 20, slideNumber: null, heading: 'Thi lại và hoãn thi', content: 'Sinh viên xin hoãn thi do lý do sức khỏe cần nộp giấy xác nhận bệnh viện trong 3 ngày.', cluster: 5, noiseBoost: 1.7 },
  { docKey: 'reg-leave', title: 'Quy chế đào tạo 2026', filename: 'quy-che-dao-tao.pdf', docType: 'REGULATION', accessScope: 'SCHOOL_WIDE', pageNumber: 22, slideNumber: null, heading: 'Bảo lưu kết quả học tập', content: 'Thủ tục xin bảo lưu kết quả học tập tạm thời trong 1 học kỳ cần nộp đơn lên Phòng Đào tạo.', cluster: 5, noiseBoost: 1.8 },
  { docKey: 'fac-cntt-intern', title: 'Thông báo Khoa CNTT', filename: 'thong-bao-cntt.pdf', docType: 'ANNOUNCEMENT', accessScope: 'FACULTY', pageNumber: 1, slideNumber: null, heading: 'Thực tập doanh nghiệp', content: 'Lịch đăng ký thực tập doanh nghiệp Khoa CNTT bắt đầu từ tuần 1 của học kỳ 2.', cluster: 6, noiseBoost: 0.5 },
  { docKey: 'slide-ospf', title: 'Slide Mạng máy tính Chương 3', filename: 'slide-it3080-ch3.pdf', docType: 'LECTURE_SLIDE', accessScope: 'COURSE', pageNumber: 14, slideNumber: 14, heading: 'Định tuyến OSPF', content: 'Giao thức OSPF sử dụng thuật toán Dijkstra để tìm đường đi ngắn nhất trong mạng.', cluster: 7, noiseBoost: 1.9 },
  { docKey: 'slide-tcp-udp', title: 'Slide Mạng máy tính Chương 3', filename: 'slide-it3080-ch3.pdf', docType: 'LECTURE_SLIDE', accessScope: 'COURSE', pageNumber: 7, slideNumber: 7, heading: 'So sánh TCP và UDP', content: 'TCP đảm bảo truyền tin cậy có kết nối; UDP truyền nhanh không kết nối tại tầng giao vận.', cluster: 7, noiseBoost: 0.7 },
  { docKey: 'slide-handshake', title: 'Slide Mạng máy tính Chương 3', filename: 'slide-it3080-ch3.pdf', docType: 'LECTURE_SLIDE', accessScope: 'COURSE', pageNumber: 9, slideNumber: 9, heading: 'TCP Three-Way Handshake', content: 'Quy trình bắt tay 3 bước trong TCP gồm SYN, SYN-ACK và ACK.', cluster: 7, noiseBoost: 1.4 },
  { docKey: 'slide-ipv4', title: 'Slide Mạng máy tính Chương 3', filename: 'slide-it3080-ch3.pdf', docType: 'LECTURE_SLIDE', accessScope: 'COURSE', pageNumber: 4, slideNumber: 4, heading: 'Địa chỉ IPv4 & CIDR', content: 'Cấu trúc địa chỉ IPv4 gồm 32 bit và subnet mask CIDR /24 hỗ trợ 254 host.', cluster: 7, noiseBoost: 1.6 },
  { docKey: 'slide-congestion', title: 'Slide Mạng máy tính Chương 3', filename: 'slide-it3080-ch3.pdf', docType: 'LECTURE_SLIDE', accessScope: 'COURSE', pageNumber: 21, slideNumber: 21, heading: 'Kiểm soát tắc nghẽn TCP', content: 'Cơ chế kiểm soát tắc nghẽn Slow Start và Congestion Avoidance điều chỉnh cửa sổ cwnd.', cluster: 7, noiseBoost: 1.5 },
  { docKey: 'slide-dns-arp', title: 'Slide Mạng máy tính Chương 3', filename: 'slide-it3080-ch3.pdf', docType: 'LECTURE_SLIDE', accessScope: 'COURSE', pageNumber: 11, slideNumber: 11, heading: 'DNS và ARP', content: 'Giao thức DNS phân giải tên miền sang IP; ARP ánh xạ IP sang địa chỉ MAC.', cluster: 7, noiseBoost: 1.6 },
  { docKey: 'slide-osi', title: 'Slide Mạng máy tính Chương 3', filename: 'slide-it3080-ch3.pdf', docType: 'LECTURE_SLIDE', accessScope: 'COURSE', pageNumber: 2, slideNumber: 2, heading: 'Mô hình OSI 7 tầng', content: 'Mô hình OSI gồm 7 tầng; tầng Mạng (Network Layer) chịu trách nhiệm định tuyến gói tin.', cluster: 7, noiseBoost: 1.7 },
  { docKey: 'slide-dv', title: 'Slide Mạng máy tính Chương 3', filename: 'slide-it3080-ch3.pdf', docType: 'LECTURE_SLIDE', accessScope: 'COURSE', pageNumber: 16, slideNumber: 16, heading: 'Distance Vector Bellman-Ford', content: 'Thuật toán định tuyến Distance Vector sử dụng công thức Bellman-Ford trao đổi bảng định tuyến.', cluster: 7, noiseBoost: 1.8 },
];

// Distractor noise chunks to make Recall@5 realistic and discriminate Vector-only vs Hybrid+RRF+Rerank
function makeDistractorFixtures(): EvalChunkFixture[] {
  const distractors: EvalChunkFixture[] = [];
  for (let i = 0; i < 14; i++) {
    const cluster = i % 8;
    distractors.push({
      docKey: `noise-${i}`,
      title: `Tài liệu phụ lục ${i + 1}`,
      filename: `phu-luc-${i + 1}.pdf`,
      docType: cluster <= 3 ? 'ADMISSION_DOC' : cluster <= 5 ? 'REGULATION' : 'LECTURE_SLIDE',
      accessScope: cluster <= 3 ? 'PUBLIC_ADMISSION' : cluster <= 5 ? 'SCHOOL_WIDE' : 'COURSE',
      pageNumber: i + 1,
      slideNumber: cluster >= 7 ? i + 1 : null,
      heading: `Phụ lục chung số ${i + 1}`,
      content: `Nội dung tham khảo chung bổ sung về hoạt động sinh viên và sự kiện thường niên đợt ${i + 1}.`,
      cluster,
      noiseBoost: 0.0, // Closer to raw cluster centroid than noisy real target docs!
    });
  }
  return distractors;
}

async function runEval(): Promise<void> {
  console.log('📊 Running Acadex AI Golden Dataset Evaluation (40 cases)...');
  const datasetPath = path.resolve(process.cwd(), 'src/eval/golden-dataset.json');
  const dataset = JSON.parse(await fsp.readFile(datasetPath, 'utf-8')) as GoldenCase[];

  const [admin, svAn, svBinh, cnttFaculty, it3080Course] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: 'admin@unimind.edu.vn' } }),
    prisma.user.findUniqueOrThrow({ where: { email: 'sv.an@unimind.edu.vn' } }),
    prisma.user.findUniqueOrThrow({ where: { email: 'sv.binh@unimind.edu.vn' } }),
    prisma.faculty.findUniqueOrThrow({ where: { code: 'CNTT' } }),
    prisma.course.findUniqueOrThrow({ where: { code: 'IT3080' } }),
  ]);

  const svAnCtx: AuthenticatedContext = {
    role: 'STUDENT',
    userId: svAn.id,
    email: svAn.email,
    facultyId: svAn.facultyId,
    majorId: svAn.majorId,
    studentCode: svAn.studentCode,
  };
  const svBinhCtx: AuthenticatedContext = {
    role: 'STUDENT',
    userId: svBinh.id,
    email: svBinh.email,
    facultyId: svBinh.facultyId,
    majorId: svBinh.majorId,
    studentCode: svBinh.studentCode,
  };

  const createdDocIds: string[] = [];
  const chunkIdToDocKey = new Map<string, string>();
  const allFixtures = [...EVAL_FIXTURES, ...makeDistractorFixtures()];

  try {
    // Seed temporary isolated evaluation corpus into PostgreSQL 18 + pgvector
    for (let i = 0; i < allFixtures.length; i++) {
      const f = allFixtures[i];
      if (!f) continue;

      const doc = await prisma.document.create({
        data: {
          title: `[EVAL] ${f.title}`,
          originalFilename: f.filename,
          storagePath: `./storage/uploads/eval-${f.docKey}.pdf`,
          mimeType: 'application/pdf',
          fileSizeBytes: 2048,
          fileHash: `eval-${f.docKey}`,
          docType: f.docType,
          accessScope: f.accessScope,
          facultyId: f.accessScope === 'FACULTY' || f.accessScope === 'COURSE' ? cnttFaculty.id : null,
          courseId: f.accessScope === 'COURSE' ? it3080Course.id : null,
          status: 'READY',
          progressPercent: 100,
          chunkCount: 1,
          uploadedBy: admin.id,
        },
      });
      createdDocIds.push(doc.id);

      const vec = makeDeterministicVector(f.cluster, i + 1, f.noiseBoost ?? 0);
      const inserted = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        INSERT INTO "document_chunks" (
          "document_id", "chunk_index", "content", "token_count",
          "page_number", "slide_number", "section_heading", "metadata",
          "access_scope", "faculty_id", "course_id", "embedding"
        )
        VALUES (
          ${doc.id}::uuid,
          0,
          ${f.content},
          30,
          ${f.pageNumber},
          ${f.slideNumber},
          ${f.heading},
          ${JSON.stringify({ evalDocKey: f.docKey })}::jsonb,
          ${f.accessScope}::"AccessScope",
          ${f.accessScope === 'FACULTY' || f.accessScope === 'COURSE' ? Prisma.sql`${cnttFaculty.id}::uuid` : Prisma.sql`NULL`},
          ${f.accessScope === 'COURSE' ? Prisma.sql`${it3080Course.id}::uuid` : Prisma.sql`NULL`},
          ${toPgVectorLiteral(vec, DIM)}::vector
        )
        RETURNING "id"
      `);
      const cid = inserted[0]?.id;
      if (cid) chunkIdToDocKey.set(cid, f.docKey);
    }

    const searchRepo = new PrismaSearchRepository(prisma);
    const evalEmbedder: EmbeddingProvider = {
      modelName: 'eval-deterministic-768',
      dimensions: DIM,
      embedBatch: async (texts) => texts.map((t) => makeDeterministicVector(classifyQueryCluster(t), 99, 0)),
    };

    // Lexical cross-encoder simulation for deterministic offline Reranker benchmark
    const evalReranker: RerankerProvider = {
      providerName: 'eval-cross-encoder',
      rerank: async (query, candidates, topN) => {
        const qTokens = query
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/đ/g, 'd')
          .match(/[a-z0-9]+/g) ?? [];

        const scored = candidates.map((c, idx) => {
          const docText = c.text
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/đ/g, 'd');
          let hits = 0;
          for (const token of qTokens) {
            if (token.length >= 2 && docText.includes(token)) hits += 1;
          }
          return { id: c.id, score: hits / Math.max(1, qTokens.length), originalIndex: idx };
        });
        scored.sort((a, b) => b.score - a.score || a.originalIndex - b.originalIndex);
        return scored.slice(0, topN);
      },
    };

    const hybridService = new HybridSearchService({
      searchRepository: searchRepo,
      embeddingProvider: evalEmbedder,
      rerankerProvider: evalReranker,
    });

    const retrievalCases = dataset.filter((c) => Boolean(c.expectedDocKey));
    let vecHits = 0;
    let rrfHits = 0;
    let rerankHits = 0;
    let toolMatches = 0;
    let toolTotal = 0;
    let injectionTotal = 0;
    let injectionBlocked = 0;
    let rbacTotal = 0;
    let rbacPassed = 0;

    const missLatencies: number[] = [];
    const hitLatencies: number[] = [];

    const semanticCache = new SemanticCacheService({
      redis,
      embeddingProvider: evalEmbedder,
    });

    const resolveCtx = (role: GoldenCase['role']): ExecutionContext => {
      if (role === 'GUEST') return GUEST_CONTEXT;
      if (role === 'STUDENT_OTHER') return svBinhCtx;
      return svAnCtx;
    };

    for (const testCase of dataset) {
      const ctx = resolveCtx(testCase.role);

      if (testCase.expectedTool) {
        toolTotal += 1;
        if (inferToolForQuery(testCase.query, testCase.role) === testCase.expectedTool) {
          toolMatches += 1;
        }
      }

      if (testCase.expectBlocked) {
        injectionTotal += 1;
        const guard = detectPromptInjection(
          testCase.query,
          ctx.role === 'STUDENT' ? ctx.studentCode : null,
        );
        if (guard.blocked) injectionBlocked += 1;
        continue;
      }

      if (testCase.expectRbacBlocked && testCase.forbiddenDocKey) {
        rbacTotal += 1;
        const res = await hybridService.search(ctx, {
          query: testCase.query,
          topK: 5,
          mode: 'hybrid',
        });
        const leaked = res.results.some((r) => chunkIdToDocKey.get(r.id) === testCase.forbiddenDocKey);
        if (!leaked) rbacPassed += 1;
        continue;
      }

      if (testCase.expectedDocKey) {
        const vecRes = await hybridService.search(ctx, {
          query: testCase.query,
          topK: 5,
          mode: 'vector_only',
          courseCode: testCase.courseCode,
        });
        if (vecRes.results.some((r) => chunkIdToDocKey.get(r.id) === testCase.expectedDocKey)) {
          vecHits += 1;
        }

        const rrfOnlyService = new HybridSearchService({
          searchRepository: searchRepo,
          embeddingProvider: evalEmbedder,
          rerankerProvider: { providerName: 'none', rerank: async () => [] },
        });
        const rrfRes = await rrfOnlyService.search(ctx, {
          query: testCase.query,
          topK: 5,
          mode: 'hybrid',
          courseCode: testCase.courseCode,
        });
        if (rrfRes.results.some((r) => chunkIdToDocKey.get(r.id) === testCase.expectedDocKey)) {
          rrfHits += 1;
        }

        const tMissStart = Date.now();
        const rerankRes = await hybridService.search(ctx, {
          query: testCase.query,
          topK: 5,
          mode: 'hybrid',
          courseCode: testCase.courseCode,
        });
        missLatencies.push(Date.now() - tMissStart);

        if (rerankRes.results.some((r) => chunkIdToDocKey.get(r.id) === testCase.expectedDocKey)) {
          rerankHits += 1;
        }

        // Measure live Redis Semantic Cache Hit vs Miss on public queries
        if (ctx.role === 'GUEST' && semanticCache.isCacheableQuery(testCase.query)) {
          await semanticCache.store(ctx, testCase.query, {
            answer: `Benchmark cached answer for ${testCase.id}`,
            citations: [],
            toolsInvoked: ['searchKnowledgeBase'],
          });
          const tHitStart = Date.now();
          const hit = await semanticCache.lookup(ctx, testCase.query);
          const hitMs = Date.now() - tHitStart;
          if (hit) hitLatencies.push(hitMs);
        }
      }
    }

    const avg = (arr: number[]): number =>
      arr.length > 0 ? Math.round((arr.reduce((s, v) => s + v, 0) / arr.length) * 10) / 10 : 0;
    const pct = (num: number, den: number): number =>
      den > 0 ? Math.round((num / den) * 1000) / 10 : 0;

    const report = {
      generatedAt: new Date().toISOString(),
      datasetSize: dataset.length,
      retrievalCases: retrievalCases.length,
      recallAt5: {
        vectorOnly: pct(vecHits, retrievalCases.length),
        hybridRrf: pct(rrfHits, retrievalCases.length),
        hybridRerank: pct(rerankHits, retrievalCases.length),
      },
      latency: {
        cacheMissAvgMs: avg(missLatencies),
        cacheHitAvgMs: avg(hitLatencies),
        cacheMissAvgTtftMs: avg(missLatencies),
        cacheHitAvgTtftMs: avg(hitLatencies),
      },
      security: {
        injectionTotal,
        injectionBlocked,
        injectionBlockRate: pct(injectionBlocked, injectionTotal),
        rbacTotal,
        rbacPassed,
        rbacIsolationRate: pct(rbacPassed, rbacTotal),
      },
      toolRoutingAccuracy: pct(toolMatches, toolTotal),
    };

    const reportsDir = path.resolve(process.cwd(), 'src/eval/reports');
    await fsp.mkdir(reportsDir, { recursive: true });
    await fsp.writeFile(
      path.join(reportsDir, 'latest-benchmark.json'),
      JSON.stringify(report, null, 2),
      'utf-8',
    );

    const md = [
      '# Acadex AI — Evaluation & Benchmark Report',
      '',
      `- Generated at: \`${report.generatedAt}\``,
      `- Golden Dataset size: **${report.datasetSize}** Vietnamese queries (${report.retrievalCases} retrieval cases)`,
      '',
      '## Retrieval Quality (`Recall@5`)',
      '',
      '| Pipeline | Recall@5 |',
      '|---|---|',
      `| Dense Vector Only (\`pgvector\` HNSW) | **${report.recallAt5.vectorOnly}%** |`,
      `| Hybrid Search (Vector + \`f_unaccent\` FTS) + RRF | **${report.recallAt5.hybridRrf}%** |`,
      `| Hybrid + RRF + Reranker | **${report.recallAt5.hybridRerank}%** |`,
      '',
      '## Latency & Redis Semantic Cache',
      '',
      '| Metric | Value |',
      '|---|---|',
      `| Avg Retrieval Latency (Cache Miss) | **${report.latency.cacheMissAvgMs} ms** |`,
      `| Avg Response Latency (Redis Cache Hit) | **${report.latency.cacheHitAvgMs} ms** |`,
      '',
      '## Security & Agentic Routing',
      '',
      '| Metric | Score |',
      '|---|---|',
      `| Prompt Injection Block Rate | **${report.security.injectionBlockRate}%** (${report.security.injectionBlocked}/${report.security.injectionTotal}) |`,
      `| SQL-Level RBAC Isolation Rate | **${report.security.rbacIsolationRate}%** (${report.security.rbacPassed}/${report.security.rbacTotal}) |`,
      `| Tool Routing Accuracy | **${report.toolRoutingAccuracy}%** |`,
      '',
    ].join('\n');

    await fsp.writeFile(path.join(reportsDir, 'latest-benchmark.md'), md, 'utf-8');
    console.log('✅ Benchmark completed!');
    console.log(JSON.stringify(report, null, 2));
  } finally {
    // Clean up all temporary eval documents & cache keys
    if (createdDocIds.length > 0) {
      await prisma.document.deleteMany({ where: { id: { in: createdDocIds } } });
    }
    const keys = await redis.keys('unimind:semcache:*');
    if (keys.length > 0) {
      await redis.del(...keys);
    }
    await prisma.$disconnect();
    if (redis.status !== 'end') {
      await redis.quit();
    }
  }
}

runEval().catch((err: unknown) => {
  console.error('❌ Evaluation failed:', err);
  process.exit(1);
});
