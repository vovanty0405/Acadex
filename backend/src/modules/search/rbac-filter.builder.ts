import { Prisma, type DocumentType } from '@prisma/client';
import type { ExecutionContext } from '../../shared/types/auth.types';
import type { SearchCategory } from './search.types';

const CATEGORY_TO_DOC_TYPE: Record<SearchCategory, DocumentType> = {
  ADMISSION: 'ADMISSION_DOC',
  REGULATION: 'REGULATION',
  ANNOUNCEMENT: 'ANNOUNCEMENT',
  LECTURE_SLIDE: 'LECTURE_SLIDE',
};

/**
 * Security invariant: Document RBAC filtering MUST happen directly inside the SQL WHERE clause.
 * Expects table aliases: `c` = document_chunks, `d` = documents.
 */
export function buildDocumentRbacWhereSql(ctx: ExecutionContext): Prisma.Sql {
  if (ctx.role === 'GUEST') {
    return Prisma.sql`c."access_scope" = 'PUBLIC_ADMISSION'::"AccessScope"`;
  }

  if (ctx.role === 'ADMIN') {
    return Prisma.sql`TRUE`;
  }

  const conditions: Prisma.Sql[] = [
    Prisma.sql`c."access_scope" IN ('PUBLIC_ADMISSION'::"AccessScope", 'SCHOOL_WIDE'::"AccessScope")`,
  ];

  if (ctx.facultyId) {
    conditions.push(
      Prisma.sql`(c."access_scope" = 'FACULTY'::"AccessScope" AND c."faculty_id" = ${ctx.facultyId}::uuid)`,
    );
  }

  if (ctx.role === 'STUDENT') {
    conditions.push(
      Prisma.sql`(
        c."access_scope" = 'COURSE'::"AccessScope"
        AND EXISTS (
          SELECT 1
          FROM "enrollments" e
          WHERE e."student_id" = ${ctx.userId}::uuid
            AND e."course_id" = c."course_id"
            AND e."status" IN ('ENROLLED'::"EnrollmentStatus", 'COMPLETED'::"EnrollmentStatus")
        )
      )`,
    );
  } else {
    // LECTURER: own uploaded documents or courses they teach
    conditions.push(
      Prisma.sql`(
        c."access_scope" = 'COURSE'::"AccessScope"
        AND (
          d."uploaded_by" = ${ctx.userId}::uuid
          OR EXISTS (
            SELECT 1
            FROM "courses" crs
            WHERE crs."id" = c."course_id"
              AND crs."lecturer_id" = ${ctx.userId}::uuid
          )
        )
      )`,
    );
  }

  return Prisma.sql`(${Prisma.join(conditions, ' OR ')})`;
}

export function buildOptionalFilterSql(filters?: {
  category?: SearchCategory;
  courseCode?: string;
}): Prisma.Sql {
  const clauses: Prisma.Sql[] = [];

  if (filters?.category) {
    const docType = CATEGORY_TO_DOC_TYPE[filters.category];
    clauses.push(Prisma.sql`d."doc_type" = ${docType}::"DocumentType"`);
  }

  if (filters?.courseCode) {
    const normalizedCode = filters.courseCode.trim().toUpperCase();
    clauses.push(
      Prisma.sql`EXISTS (
        SELECT 1
        FROM "courses" fc
        WHERE fc."id" = c."course_id"
          AND UPPER(fc."code") = ${normalizedCode}
      )`,
    );
  }

  if (clauses.length === 0) {
    return Prisma.sql`TRUE`;
  }

  return Prisma.sql`(${Prisma.join(clauses, ' AND ')})`;
}
