import { Type } from '@google/genai';
import { z } from 'zod';
import type { AdmissionsService } from '../../admissions/admissions.service';
import type { AgentToolDefinition } from './tool.interface';

const ALL_ROLES = ['GUEST', 'STUDENT', 'LECTURER', 'ADMIN'] as const;

export function createAdmissionTools(admissionsService: AdmissionsService): AgentToolDefinition[] {
  const getAdmissionScoresTool: AgentToolDefinition = {
    name: 'getAdmissionScores',
    description:
      'Tra cứu điểm trúng tuyển (điểm chuẩn) đại học theo ngành học (tên hoặc mã ngành), năm, phương thức xét tuyển (THPT, HOC_BA, DGNL, TUYEN_THANG) và tổ hợp môn.',
    allowedRoles: ALL_ROLES,
    isPrivate: false,
    argsSchema: z.object({
      majorQuery: z.string().trim().min(1).max(120),
      year: z.number().int().min(2000).max(2100).optional(),
      method: z.enum(['THPT', 'HOC_BA', 'DGNL', 'TUYEN_THANG']).optional(),
      combination: z.string().trim().min(1).max(20).optional(),
    }),
    declaration: {
      name: 'getAdmissionScores',
      description:
        'Tra cứu điểm chuẩn đại học theo tên/mã ngành, năm, phương thức xét tuyển và tổ hợp môn.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          majorQuery: { type: Type.STRING, description: 'Tên ngành hoặc mã ngành (vd: "Công nghệ thông tin", "CNTT", "7480201").' },
          year: { type: Type.INTEGER, description: 'Năm tuyển sinh (vd: 2023, 2024, 2025).' },
          method: { type: Type.STRING, description: 'Phương thức: THPT, HOC_BA, DGNL, hoặc TUYEN_THANG.' },
          combination: { type: Type.STRING, description: 'Tổ hợp môn (vd: A00, A01, D01, DGNL_HCM).' },
        },
        required: ['majorQuery'],
      },
    },
    async execute(rawArgs) {
      const args = rawArgs as {
        majorQuery: string;
        year?: number;
        method?: 'THPT' | 'HOC_BA' | 'DGNL' | 'TUYEN_THANG';
        combination?: string;
      };
      const major = await admissionsService.findMajorByQuery(args.majorQuery);
      if (!major) {
        return {
          summary: `Không tìm thấy ngành học "${args.majorQuery}"`,
          payload: { found: false, scores: [] },
        };
      }
      const scores = await admissionsService.listScores({
        majorCode: major.code,
        year: args.year,
        method: args.method,
        combination: args.combination?.toUpperCase(),
      });
      return {
        summary: `Đã tra cứu ${scores.length} mốc điểm chuẩn ngành ${major.name} (${major.code})`,
        payload: {
          found: true,
          major: {
            code: major.code,
            name: major.name,
            facultyName: major.faculty.name,
            annualQuota: major.annualQuota,
            tuitionPerYearVnd: major.tuitionPerYearVnd,
          },
          scores,
        },
      };
    },
  };

  const compareAdmissionTrendsTool: AgentToolDefinition = {
    name: 'compareAdmissionTrends',
    description:
      'Phân tích biến động điểm trúng tuyển của một ngành học qua nhiều năm gần nhất (tăng/giảm, thấp nhất, cao nhất, chỉ tiêu).',
    allowedRoles: ALL_ROLES,
    isPrivate: false,
    argsSchema: z.object({
      majorQuery: z.string().trim().min(1).max(120),
      method: z.enum(['THPT', 'HOC_BA', 'DGNL', 'TUYEN_THANG']).default('THPT'),
      combination: z.string().trim().min(1).max(20).default('A00'),
    }),
    declaration: {
      name: 'compareAdmissionTrends',
      description: 'So sánh và phân tích xu hướng điểm chuẩn 3 năm gần nhất của một ngành.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          majorQuery: { type: Type.STRING, description: 'Tên hoặc mã ngành (vd: "CNTT", "7480201").' },
          method: { type: Type.STRING, description: 'Phương thức xét tuyển (mặc định THPT).' },
          combination: { type: Type.STRING, description: 'Tổ hợp môn (mặc định A00).' },
        },
        required: ['majorQuery'],
      },
    },
    async execute(rawArgs) {
      const args = rawArgs as {
        majorQuery: string;
        method: 'THPT' | 'HOC_BA' | 'DGNL' | 'TUYEN_THANG';
        combination: string;
      };
      const trend = await admissionsService.compareTrends(
        args.majorQuery,
        args.method,
        args.combination.toUpperCase(),
      );
      return {
        summary: `Xu hướng điểm chuẩn ${trend.major.name} (${trend.points.length} năm, khối ${trend.combination})`,
        payload: trend,
      };
    },
  };

  const suggestEligibleMajorsTool: AgentToolDefinition = {
    name: 'suggestEligibleMajors',
    description:
      'Gợi ý các ngành có khả năng trúng tuyển dựa trên điểm thi, tổ hợp môn và phương thức xét tuyển (tự tách biệt thang 30 THPT và thang 1200 ĐGNL).',
    allowedRoles: ALL_ROLES,
    isPrivate: false,
    argsSchema: z.object({
      score: z.number().min(0).max(1200),
      combination: z.string().trim().min(1).max(20).default('A00'),
      year: z.number().int().min(2000).max(2100).optional(),
      method: z.enum(['THPT', 'HOC_BA', 'DGNL', 'TUYEN_THANG']).default('THPT'),
    }),
    declaration: {
      name: 'suggestEligibleMajors',
      description: 'Gợi ý các ngành phù hợp với mức điểm và tổ hợp môn của thí sinh.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          score: { type: Type.NUMBER, description: 'Tổng điểm của thí sinh (thang 30 cho THPT/HOC_BA, thang 1200 cho DGNL).' },
          combination: { type: Type.STRING, description: 'Tổ hợp môn (vd: A00, A01, D01, DGNL_HCM).' },
          year: { type: Type.INTEGER, description: 'Năm điểm chuẩn tham chiếu (mặc định năm mới nhất).' },
          method: { type: Type.STRING, description: 'Phương thức xét tuyển (mặc định THPT).' },
        },
        required: ['score'],
      },
    },
    async execute(rawArgs) {
      const args = rawArgs as {
        score: number;
        combination: string;
        year?: number;
        method: 'THPT' | 'HOC_BA' | 'DGNL' | 'TUYEN_THANG';
      };
      const suggestion = await admissionsService.suggestEligibleMajors(
        args.score,
        args.combination.toUpperCase(),
        args.year,
        args.method,
      );
      return {
        summary: `Gợi ý ${suggestion.eligible.length} ngành phù hợp với ${args.score} điểm (${args.combination.toUpperCase()})`,
        payload: suggestion,
      };
    },
  };

  return [getAdmissionScoresTool, compareAdmissionTrendsTool, suggestEligibleMajorsTool];
}
