import { z } from 'zod';

const optionalUuidSchema = z.preprocess(
  (value) => (value === '' || value === 'null' || value === undefined ? undefined : value),
  z.string().uuid('Invalid UUID').optional(),
);

const optionalTitleSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().max(255).optional(),
);

export const documentIdParamSchema = z.object({
  id: z.string().uuid('Invalid document ID'),
});

export const dlqJobIdParamSchema = z.object({
  jobId: z.string().min(1, 'Job ID is required'),
});

function validateScopeIntegrity(
  data: { accessScope: string; facultyId?: string; courseId?: string },
  ctx: z.RefinementCtx,
): void {
  if (data.accessScope === 'FACULTY') {
    if (!data.facultyId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['facultyId'],
        message: 'facultyId is required when accessScope is FACULTY',
      });
    }
    if (data.courseId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['courseId'],
        message: 'courseId must be omitted when accessScope is FACULTY',
      });
    }
  }

  if (data.accessScope === 'COURSE' && !data.courseId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['courseId'],
      message: 'courseId is required when accessScope is COURSE',
    });
  }

  if (data.accessScope === 'PUBLIC_ADMISSION' || data.accessScope === 'SCHOOL_WIDE') {
    if (data.facultyId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['facultyId'],
        message: `facultyId must be omitted when accessScope is ${data.accessScope}`,
      });
    }
    if (data.courseId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['courseId'],
        message: `courseId must be omitted when accessScope is ${data.accessScope}`,
      });
    }
  }
}

export const uploadDocumentBodySchema = z
  .object({
    title: optionalTitleSchema,
    docType: z.enum(['ADMISSION_DOC', 'REGULATION', 'ANNOUNCEMENT', 'LECTURE_SLIDE']),
    accessScope: z.enum(['PUBLIC_ADMISSION', 'SCHOOL_WIDE', 'FACULTY', 'COURSE']),
    facultyId: optionalUuidSchema,
    courseId: optionalUuidSchema,
  })
  .superRefine(validateScopeIntegrity);

export const batchUploadDocumentBodySchema = z
  .object({
    docType: z.enum(['ADMISSION_DOC', 'REGULATION', 'ANNOUNCEMENT', 'LECTURE_SLIDE']),
    accessScope: z.enum(['PUBLIC_ADMISSION', 'SCHOOL_WIDE', 'FACULTY', 'COURSE']),
    facultyId: optionalUuidSchema,
    courseId: optionalUuidSchema,
  })
  .superRefine(validateScopeIntegrity);

export type UploadDocumentBody = z.infer<typeof uploadDocumentBodySchema>;
export type BatchUploadDocumentBody = z.infer<typeof batchUploadDocumentBodySchema>;
export type DocumentIdParam = z.infer<typeof documentIdParamSchema>;
export type DlqJobIdParam = z.infer<typeof dlqJobIdParamSchema>;
