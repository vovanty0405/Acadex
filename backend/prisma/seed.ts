import 'dotenv/config';
import bcrypt from 'bcryptjs';
import {
  AdmissionMethod,
  EnrollmentStatus,
  PrismaClient,
  UserRole,
} from '@prisma/client';

const prisma = new PrismaClient();

const DEFAULT_DEV_PASSWORD = 'Password123!';

interface SeedScoreInput {
  majorCode: string;
  year: number;
  method: AdmissionMethod;
  subjectCombination: string;
  cutoffScore: number;
  scaleMax: number;
  note?: string;
}

async function main(): Promise<void> {
  console.log('🌱 Seeding UniMind database...');

  // 1. Faculties
  const facultyInputs = [
    { code: 'CNTT', name: 'Khoa Công nghệ Thông tin' },
    { code: 'KT', name: 'Khoa Kinh tế' },
    { code: 'DTVT', name: 'Khoa Điện tử - Viễn thông' },
  ];

  const facultyMap = new Map<string, string>();
  for (const input of facultyInputs) {
    const faculty = await prisma.faculty.upsert({
      where: { code: input.code },
      update: { name: input.name },
      create: input,
    });
    facultyMap.set(input.code, faculty.id);
  }

  const getFacultyId = (code: string): string => {
    const id = facultyMap.get(code);
    if (!id) throw new Error(`Missing faculty ID for code: ${code}`);
    return id;
  };

  // 2. Majors
  const majorInputs = [
    {
      code: '7480201',
      name: 'Công nghệ thông tin',
      facultyCode: 'CNTT',
      requiredCredits: 132,
      tuitionPerYearVnd: 28000000,
      annualQuota: 420,
      description: 'Đào tạo kỹ sư phần mềm, hệ thống phân tán, dữ liệu và AI ứng dụng.',
    },
    {
      code: '7480101',
      name: 'Khoa học máy tính',
      facultyCode: 'CNTT',
      requiredCredits: 132,
      tuitionPerYearVnd: 30000000,
      annualQuota: 180,
      description: 'Chuyên sâu thuật toán, trí tuệ nhân tạo, học máy và xử lý ngôn ngữ tự nhiên.',
    },
    {
      code: '7480202',
      name: 'An toàn thông tin',
      facultyCode: 'CNTT',
      requiredCredits: 130,
      tuitionPerYearVnd: 29000000,
      annualQuota: 150,
      description: 'Bảo mật mạng, kiểm thử xâm nhập, mật mã học và ứng cứu sự cố an ninh mạng.',
    },
    {
      code: '7340101',
      name: 'Quản trị kinh doanh',
      facultyCode: 'KT',
      requiredCredits: 125,
      tuitionPerYearVnd: 24000000,
      annualQuota: 300,
      description: 'Quản lý doanh nghiệp, chiến lược kinh doanh, marketing và vận hành.',
    },
    {
      code: '7340201',
      name: 'Tài chính - Ngân hàng',
      facultyCode: 'KT',
      requiredCredits: 126,
      tuitionPerYearVnd: 24500000,
      annualQuota: 260,
      description: 'Tài chính doanh nghiệp, phân tích đầu tư, ngân hàng số và quản trị rủi ro.',
    },
    {
      code: '7520207',
      name: 'Kỹ thuật Điện tử - Viễn thông',
      facultyCode: 'DTVT',
      requiredCredits: 135,
      tuitionPerYearVnd: 27000000,
      annualQuota: 220,
      description: 'Thiết kế vi mạch, IoT, hệ thống nhúng và truyền thông không dây 5G/6G.',
    },
  ];

  const majorMap = new Map<string, string>();
  for (const input of majorInputs) {
    const major = await prisma.major.upsert({
      where: { code: input.code },
      update: {
        name: input.name,
        facultyId: getFacultyId(input.facultyCode),
        requiredCredits: input.requiredCredits,
        tuitionPerYearVnd: input.tuitionPerYearVnd,
        annualQuota: input.annualQuota,
        description: input.description,
      },
      create: {
        code: input.code,
        name: input.name,
        facultyId: getFacultyId(input.facultyCode),
        requiredCredits: input.requiredCredits,
        tuitionPerYearVnd: input.tuitionPerYearVnd,
        annualQuota: input.annualQuota,
        description: input.description,
      },
    });
    majorMap.set(input.code, major.id);
  }

  const getMajorId = (code: string): string => {
    const id = majorMap.get(code);
    if (!id) throw new Error(`Missing major ID for code: ${code}`);
    return id;
  };

  // 3. Admission Scores (3 years: 2023, 2024, 2025)
  const scoreInputs: SeedScoreInput[] = [
    // CNTT (7480201)
    { majorCode: '7480201', year: 2023, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 25.1, scaleMax: 30 },
    { majorCode: '7480201', year: 2023, method: AdmissionMethod.THPT, subjectCombination: 'A01', cutoffScore: 25.3, scaleMax: 30 },
    { majorCode: '7480201', year: 2023, method: AdmissionMethod.HOC_BA, subjectCombination: 'A00', cutoffScore: 26.8, scaleMax: 30 },
    { majorCode: '7480201', year: 2023, method: AdmissionMethod.DGNL, subjectCombination: 'DGNL_HCM', cutoffScore: 845, scaleMax: 1200 },
    { majorCode: '7480201', year: 2024, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 25.85, scaleMax: 30 },
    { majorCode: '7480201', year: 2024, method: AdmissionMethod.THPT, subjectCombination: 'A01', cutoffScore: 26.0, scaleMax: 30 },
    { majorCode: '7480201', year: 2024, method: AdmissionMethod.HOC_BA, subjectCombination: 'A00', cutoffScore: 27.2, scaleMax: 30 },
    { majorCode: '7480201', year: 2024, method: AdmissionMethod.DGNL, subjectCombination: 'DGNL_HCM', cutoffScore: 870, scaleMax: 1200 },
    { majorCode: '7480201', year: 2025, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 26.15, scaleMax: 30, note: 'Tiêu chí phụ: Toán >= 8.4' },
    { majorCode: '7480201', year: 2025, method: AdmissionMethod.THPT, subjectCombination: 'A01', cutoffScore: 26.25, scaleMax: 30 },
    { majorCode: '7480201', year: 2025, method: AdmissionMethod.HOC_BA, subjectCombination: 'A00', cutoffScore: 27.5, scaleMax: 30 },
    { majorCode: '7480201', year: 2025, method: AdmissionMethod.DGNL, subjectCombination: 'DGNL_HCM', cutoffScore: 885, scaleMax: 1200 },

    // KHMT (7480101)
    { majorCode: '7480101', year: 2023, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 26.0, scaleMax: 30 },
    { majorCode: '7480101', year: 2024, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 26.45, scaleMax: 30 },
    { majorCode: '7480101', year: 2025, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 26.7, scaleMax: 30 },
    { majorCode: '7480101', year: 2025, method: AdmissionMethod.DGNL, subjectCombination: 'DGNL_HCM', cutoffScore: 910, scaleMax: 1200 },

    // ATTT (7480202)
    { majorCode: '7480202', year: 2023, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 24.4, scaleMax: 30 },
    { majorCode: '7480202', year: 2024, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 24.9, scaleMax: 30 },
    { majorCode: '7480202', year: 2025, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 25.15, scaleMax: 30 },
    { majorCode: '7480202', year: 2025, method: AdmissionMethod.THPT, subjectCombination: 'A01', cutoffScore: 25.25, scaleMax: 30 },

    // QTKD (7340101)
    { majorCode: '7340101', year: 2023, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 22.8, scaleMax: 30 },
    { majorCode: '7340101', year: 2023, method: AdmissionMethod.THPT, subjectCombination: 'D01', cutoffScore: 23.0, scaleMax: 30 },
    { majorCode: '7340101', year: 2024, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 23.1, scaleMax: 30 },
    { majorCode: '7340101', year: 2024, method: AdmissionMethod.THPT, subjectCombination: 'D01', cutoffScore: 23.3, scaleMax: 30 },
    { majorCode: '7340101', year: 2025, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 23.25, scaleMax: 30 },
    { majorCode: '7340101', year: 2025, method: AdmissionMethod.THPT, subjectCombination: 'D01', cutoffScore: 23.5, scaleMax: 30 },

    // TCNH (7340201)
    { majorCode: '7340201', year: 2023, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 22.5, scaleMax: 30 },
    { majorCode: '7340201', year: 2024, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 22.9, scaleMax: 30 },
    { majorCode: '7340201', year: 2025, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 23.0, scaleMax: 30 },
    { majorCode: '7340201', year: 2025, method: AdmissionMethod.HOC_BA, subjectCombination: 'D01', cutoffScore: 24.8, scaleMax: 30 },

    // DTVT (7520207)
    { majorCode: '7520207', year: 2023, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 22.1, scaleMax: 30 },
    { majorCode: '7520207', year: 2024, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 22.6, scaleMax: 30 },
    { majorCode: '7520207', year: 2025, method: AdmissionMethod.THPT, subjectCombination: 'A00', cutoffScore: 23.1, scaleMax: 30 },
    { majorCode: '7520207', year: 2025, method: AdmissionMethod.DGNL, subjectCombination: 'DGNL_HCM', cutoffScore: 760, scaleMax: 1200 },
  ];

  for (const s of scoreInputs) {
    const majorId = getMajorId(s.majorCode);
    await prisma.admissionScore.upsert({
      where: {
        majorId_year_method_subjectCombination: {
          majorId,
          year: s.year,
          method: s.method,
          subjectCombination: s.subjectCombination,
        },
      },
      update: {
        cutoffScore: s.cutoffScore,
        scaleMax: s.scaleMax,
        note: s.note ?? null,
      },
      create: {
        majorId,
        year: s.year,
        method: s.method,
        subjectCombination: s.subjectCombination,
        cutoffScore: s.cutoffScore,
        scaleMax: s.scaleMax,
        note: s.note ?? null,
      },
    });
  }

  // 4. Users (dev password: Password123!)
  const passwordHash = await bcrypt.hash(DEFAULT_DEV_PASSWORD, 10);

  await prisma.user.upsert({
    where: { email: 'admin@unimind.edu.vn' },
    update: { fullName: 'Quản trị Hệ thống', role: UserRole.ADMIN, passwordHash, isActive: true },
    create: {
      email: 'admin@unimind.edu.vn',
      passwordHash,
      fullName: 'Quản trị Hệ thống',
      role: UserRole.ADMIN,
    },
  });

  const gvNguyen = await prisma.user.upsert({
    where: { email: 'gv.nguyen@unimind.edu.vn' },
    update: {
      fullName: 'TS. Nguyễn Văn Minh',
      role: UserRole.LECTURER,
      facultyId: getFacultyId('CNTT'),
      passwordHash,
      isActive: true,
    },
    create: {
      email: 'gv.nguyen@unimind.edu.vn',
      passwordHash,
      fullName: 'TS. Nguyễn Văn Minh',
      role: UserRole.LECTURER,
      facultyId: getFacultyId('CNTT'),
    },
  });

  const gvTran = await prisma.user.upsert({
    where: { email: 'gv.tran@unimind.edu.vn' },
    update: {
      fullName: 'ThS. Trần Thị Lan',
      role: UserRole.LECTURER,
      facultyId: getFacultyId('KT'),
      passwordHash,
      isActive: true,
    },
    create: {
      email: 'gv.tran@unimind.edu.vn',
      passwordHash,
      fullName: 'ThS. Trần Thị Lan',
      role: UserRole.LECTURER,
      facultyId: getFacultyId('KT'),
    },
  });

  const svAn = await prisma.user.upsert({
    where: { email: 'sv.an@unimind.edu.vn' },
    update: {
      fullName: 'Lê Hoàng An',
      role: UserRole.STUDENT,
      studentCode: 'SV2022001',
      facultyId: getFacultyId('CNTT'),
      majorId: getMajorId('7480201'),
      cohortYear: 2022,
      passwordHash,
      isActive: true,
    },
    create: {
      email: 'sv.an@unimind.edu.vn',
      passwordHash,
      fullName: 'Lê Hoàng An',
      role: UserRole.STUDENT,
      studentCode: 'SV2022001',
      facultyId: getFacultyId('CNTT'),
      majorId: getMajorId('7480201'),
      cohortYear: 2022,
    },
  });

  const svBinh = await prisma.user.upsert({
    where: { email: 'sv.binh@unimind.edu.vn' },
    update: {
      fullName: 'Phạm Đức Bình',
      role: UserRole.STUDENT,
      studentCode: 'SV2023002',
      facultyId: getFacultyId('KT'),
      majorId: getMajorId('7340101'),
      cohortYear: 2023,
      passwordHash,
      isActive: true,
    },
    create: {
      email: 'sv.binh@unimind.edu.vn',
      passwordHash,
      fullName: 'Phạm Đức Bình',
      role: UserRole.STUDENT,
      studentCode: 'SV2023002',
      facultyId: getFacultyId('KT'),
      majorId: getMajorId('7340101'),
      cohortYear: 2023,
    },
  });

  // 5. Courses
  const courseInputs = [
    { code: 'IT3080', name: 'Mạng máy tính', credits: 3, facultyCode: 'CNTT', lecturerId: gvNguyen.id },
    { code: 'IT3090', name: 'Cơ sở dữ liệu', credits: 3, facultyCode: 'CNTT', lecturerId: gvNguyen.id },
    { code: 'IT4409', name: 'Công nghệ Web', credits: 3, facultyCode: 'CNTT', lecturerId: gvNguyen.id },
    { code: 'IT3011', name: 'Cấu trúc dữ liệu và giải thuật', credits: 4, facultyCode: 'CNTT', lecturerId: gvNguyen.id },
    { code: 'EC2010', name: 'Kinh tế học đại cương', credits: 3, facultyCode: 'KT', lecturerId: gvTran.id },
  ];

  const courseMap = new Map<string, string>();
  for (const c of courseInputs) {
    const course = await prisma.course.upsert({
      where: { code: c.code },
      update: {
        name: c.name,
        credits: c.credits,
        facultyId: getFacultyId(c.facultyCode),
        lecturerId: c.lecturerId,
      },
      create: {
        code: c.code,
        name: c.name,
        credits: c.credits,
        facultyId: getFacultyId(c.facultyCode),
        lecturerId: c.lecturerId,
      },
    });
    courseMap.set(c.code, course.id);
  }

  const getCourseId = (code: string): string => {
    const id = courseMap.get(code);
    if (!id) throw new Error(`Missing course ID for code: ${code}`);
    return id;
  };

  // 6. Enrollments & Student Grades
  const enrollmentSeed = [
    // sv.an (CNTT) — IT3080 at C+ (2.5) is great for later GPA improvement simulation!
    {
      studentId: svAn.id,
      courseCode: 'IT3080',
      semester: '2024-2025-2',
      status: EnrollmentStatus.COMPLETED,
      grade: { midtermScore: 6.5, finalScore: 6.8, totalScore10: 6.7, gpa4: 2.5, letterGrade: 'C+', isCountedInGpa: true },
    },
    {
      studentId: svAn.id,
      courseCode: 'IT3090',
      semester: '2024-2025-2',
      status: EnrollmentStatus.COMPLETED,
      grade: { midtermScore: 9.0, finalScore: 8.8, totalScore10: 8.9, gpa4: 4.0, letterGrade: 'A', isCountedInGpa: true },
    },
    {
      studentId: svAn.id,
      courseCode: 'IT3011',
      semester: '2024-2025-1',
      status: EnrollmentStatus.COMPLETED,
      grade: { midtermScore: 8.0, finalScore: 8.2, totalScore10: 8.1, gpa4: 3.5, letterGrade: 'B+', isCountedInGpa: true },
    },
    {
      studentId: svAn.id,
      courseCode: 'IT4409',
      semester: '2025-2026-1',
      status: EnrollmentStatus.ENROLLED,
      grade: null,
    },
    // sv.binh (KT) — intentionally NOT enrolled in any CNTT course (for RBAC isolation testing)
    {
      studentId: svBinh.id,
      courseCode: 'EC2010',
      semester: '2024-2025-2',
      status: EnrollmentStatus.COMPLETED,
      grade: { midtermScore: 8.5, finalScore: 9.0, totalScore10: 8.8, gpa4: 4.0, letterGrade: 'A', isCountedInGpa: true },
    },
  ];

  for (const item of enrollmentSeed) {
    const courseId = getCourseId(item.courseCode);
    const enrollment = await prisma.enrollment.upsert({
      where: {
        studentId_courseId_semester: {
          studentId: item.studentId,
          courseId,
          semester: item.semester,
        },
      },
      update: { status: item.status },
      create: {
        studentId: item.studentId,
        courseId,
        semester: item.semester,
        status: item.status,
      },
    });

    if (item.grade) {
      await prisma.studentGrade.upsert({
        where: { enrollmentId: enrollment.id },
        update: {
          midtermScore: item.grade.midtermScore,
          finalScore: item.grade.finalScore,
          totalScore10: item.grade.totalScore10,
          gpa4: item.grade.gpa4,
          letterGrade: item.grade.letterGrade,
          isCountedInGpa: item.grade.isCountedInGpa,
        },
        create: {
          enrollmentId: enrollment.id,
          studentId: item.studentId,
          courseId,
          semester: item.semester,
          midtermScore: item.grade.midtermScore,
          finalScore: item.grade.finalScore,
          totalScore10: item.grade.totalScore10,
          gpa4: item.grade.gpa4,
          letterGrade: item.grade.letterGrade,
          isCountedInGpa: item.grade.isCountedInGpa,
        },
      });
    }
  }

  // 7. Default RBAC Permission Matrix (3 roles x 8 modules)
  const permissionDefaults: Array<{
    role: UserRole;
    module: string;
    canView: boolean;
    canCreate: boolean;
    canUpdate: boolean;
    canDelete: boolean;
  }> = [
    // ADMIN — full control
    { role: UserRole.ADMIN, module: 'ACCOUNTS', canView: true, canCreate: true, canUpdate: true, canDelete: true },
    { role: UserRole.ADMIN, module: 'ROLES_MATRIX', canView: true, canCreate: true, canUpdate: true, canDelete: true },
    { role: UserRole.ADMIN, module: 'FACULTIES_MAJORS', canView: true, canCreate: true, canUpdate: true, canDelete: true },
    { role: UserRole.ADMIN, module: 'COURSES_ENROLLMENTS', canView: true, canCreate: true, canUpdate: true, canDelete: true },
    { role: UserRole.ADMIN, module: 'DOCUMENTS_RAG', canView: true, canCreate: true, canUpdate: true, canDelete: true },
    { role: UserRole.ADMIN, module: 'ADMISSIONS', canView: true, canCreate: true, canUpdate: true, canDelete: true },
    { role: UserRole.ADMIN, module: 'GRADES', canView: true, canCreate: true, canUpdate: true, canDelete: true },
    { role: UserRole.ADMIN, module: 'ANALYTICS_DLQ', canView: true, canCreate: true, canUpdate: true, canDelete: true },
    // LECTURER — own faculty/courses + upload materials + grade own courses
    { role: UserRole.LECTURER, module: 'ACCOUNTS', canView: false, canCreate: false, canUpdate: false, canDelete: false },
    { role: UserRole.LECTURER, module: 'ROLES_MATRIX', canView: false, canCreate: false, canUpdate: false, canDelete: false },
    { role: UserRole.LECTURER, module: 'FACULTIES_MAJORS', canView: true, canCreate: false, canUpdate: false, canDelete: false },
    { role: UserRole.LECTURER, module: 'COURSES_ENROLLMENTS', canView: true, canCreate: true, canUpdate: true, canDelete: true },
    { role: UserRole.LECTURER, module: 'DOCUMENTS_RAG', canView: true, canCreate: true, canUpdate: true, canDelete: true },
    { role: UserRole.LECTURER, module: 'ADMISSIONS', canView: true, canCreate: false, canUpdate: false, canDelete: false },
    { role: UserRole.LECTURER, module: 'GRADES', canView: true, canCreate: true, canUpdate: true, canDelete: false },
    { role: UserRole.LECTURER, module: 'ANALYTICS_DLQ', canView: true, canCreate: false, canUpdate: false, canDelete: false },
    // STUDENT — view own grades, admissions, enrolled course slides
    { role: UserRole.STUDENT, module: 'ACCOUNTS', canView: false, canCreate: false, canUpdate: false, canDelete: false },
    { role: UserRole.STUDENT, module: 'ROLES_MATRIX', canView: false, canCreate: false, canUpdate: false, canDelete: false },
    { role: UserRole.STUDENT, module: 'FACULTIES_MAJORS', canView: false, canCreate: false, canUpdate: false, canDelete: false },
    { role: UserRole.STUDENT, module: 'COURSES_ENROLLMENTS', canView: true, canCreate: false, canUpdate: false, canDelete: false },
    { role: UserRole.STUDENT, module: 'DOCUMENTS_RAG', canView: true, canCreate: false, canUpdate: false, canDelete: false },
    { role: UserRole.STUDENT, module: 'ADMISSIONS', canView: true, canCreate: false, canUpdate: false, canDelete: false },
    { role: UserRole.STUDENT, module: 'GRADES', canView: true, canCreate: false, canUpdate: false, canDelete: false },
    { role: UserRole.STUDENT, module: 'ANALYTICS_DLQ', canView: false, canCreate: false, canUpdate: false, canDelete: false },
  ];

  for (const perm of permissionDefaults) {
    await prisma.rolePermission.upsert({
      where: { role_module: { role: perm.role, module: perm.module } },
      update: {},
      create: perm,
    });
  }

  console.log('✅ Seed completed successfully!');
  console.log('   Demo accounts (password: Password123!):');
  console.log('   - ADMIN:    admin@unimind.edu.vn');
  console.log('   - LECTURER: gv.nguyen@unimind.edu.vn (CNTT)');
  console.log('   - LECTURER: gv.tran@unimind.edu.vn (KT)');
  console.log('   - STUDENT:  sv.an@unimind.edu.vn (SV2022001, CNTT)');
  console.log('   - STUDENT:  sv.binh@unimind.edu.vn (SV2023002, KT)');
}

main()
  .catch((error: unknown) => {
    console.error('❌ Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
