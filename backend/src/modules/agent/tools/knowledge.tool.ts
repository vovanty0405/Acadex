import { Type } from '@google/genai';
import { z } from 'zod';
import type { HybridSearchService } from '../../search/hybrid-search.service';
import type { SearchCategory } from '../../search/search.types';
import type { AgentToolDefinition, CitationItem } from './tool.interface';

const ALL_ROLES = ['GUEST', 'STUDENT', 'LECTURER', 'ADMIN'] as const;

export function createKnowledgeBaseTool(
  hybridSearchService: HybridSearchService,
): AgentToolDefinition {
  return {
    name: 'searchKnowledgeBase',
    description:
      'Tìm kiếm lai (Hybrid Vector + Full-text không dấu + Reranker) trong kho tài liệu PDF/DOCX/Slide của trường (đề án tuyển sinh, quy chế học bổng, sổ tay sinh viên, thông báo, slide bài giảng). Tự động lọc phân quyền theo người dùng ở tầng SQL.',
    allowedRoles: ALL_ROLES,
    isPrivate: false,
    argsSchema: z.object({
      query: z.string().trim().min(1).max(500),
      category: z.enum(['ADMISSION', 'REGULATION', 'ANNOUNCEMENT', 'LECTURE_SLIDE']).optional(),
      courseCode: z.string().trim().min(1).max(20).optional(),
    }),
    declaration: {
      name: 'searchKnowledgeBase',
      description: 'Tìm kiếm thông tin từ tài liệu tuyển sinh, quy chế đào tạo, thông báo, và slide bài giảng.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Câu truy vấn ngắn gọn chứa từ khóa/mã học phần/số điều.' },
          category: { type: Type.STRING, description: 'Tùy chọn: ADMISSION, REGULATION, ANNOUNCEMENT, LECTURE_SLIDE.' },
          courseCode: { type: Type.STRING, description: 'Tùy chọn mã học phần (vd: IT3080) khi hỏi về slide.' },
        },
        required: ['query'],
      },
    },
    async execute(rawArgs, ctx) {
      const args = rawArgs as {
        query: string;
        category?: SearchCategory;
        courseCode?: string;
      };
      const searchRes = await hybridSearchService.search(ctx, {
        query: args.query,
        topK: 5,
        category: args.category,
        courseCode: args.courseCode?.toUpperCase(),
        mode: 'hybrid',
      });

      const citations: CitationItem[] = searchRes.results.map((r) => ({
        chunkId: r.id,
        documentId: r.documentId,
        documentTitle: r.documentTitle,
        originalFilename: r.originalFilename,
        pageNumber: r.pageNumber,
        slideNumber: r.slideNumber,
        sectionHeading: r.sectionHeading,
        citationLabel: r.citationLabel,
        score: r.finalScore,
        snippet: r.content.slice(0, 320),
        accessScope: r.accessScope,
      }));

      const usedCourseScopedData = searchRes.results.some((r) => r.accessScope === 'COURSE');

      const emptyHint =
        citations.length === 0
          ? ctx.role === 'GUEST'
            ? 'Không tìm thấy trong tài liệu Tuyển sinh công khai. Lưu ý: tài liệu quy chế/học bổng/slide nội bộ (SCHOOL_WIDE, FACULTY, COURSE) chỉ mở khi đăng nhập tài khoản Sinh viên/GV/Admin. Không cần tìm lại, hãy trả lời ngay và gợi ý người dùng đăng nhập.'
            : ctx.role === 'STUDENT'
              ? 'Không tìm thấy đoạn trích phù hợp trong tài liệu bạn có quyền truy cập (lưu ý: slide bài giảng theo môn học chỉ mở cho sinh viên đã được xếp lớp vào học phần đó theo phân quyền SQL-RBAC). Tuyệt đối KHÔNG tự trả lời dài bằng kiến thức ngoài kho tài liệu thay cho nội dung slide; hãy báo rõ chưa tìm thấy trong học liệu được cấp quyền và gợi ý sinh viên kiểm tra lại xem đã được xếp lớp học phần đó chưa.'
              : 'Không tìm thấy đoạn trích phù hợp trong kho tri thức hiện có. Không cần lặp lại truy vấn giống hệt và không tự bịa nội dung hay nguồn trích dẫn.'
          : undefined;

      const retrievalTag = searchRes.meta.embeddingFallback
        ? 'PostgreSQL FTS fallback'
        : searchRes.meta.rerankerFallback
          ? 'RRF fallback'
          : searchRes.meta.rerankerProvider;

      return {
        summary: `Tìm thấy ${citations.length} đoạn trích phù hợp (${retrievalTag})`,
        payload: {
          rerankerFallback: searchRes.meta.rerankerFallback,
          embeddingFallback: searchRes.meta.embeddingFallback,
          ...(emptyHint ? { hint: emptyHint } : {}),
          chunks: searchRes.results.map((r) => ({
            citationLabel: r.citationLabel,
            documentTitle: r.documentTitle,
            sectionHeading: r.sectionHeading,
            content: r.content,
            score: Number(r.finalScore.toFixed(4)),
          })),
        },
        citations,
        usedCourseScopedData,
      };
    },
  };
}
