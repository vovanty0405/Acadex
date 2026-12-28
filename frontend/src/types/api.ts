export type UserRole = 'STUDENT' | 'LECTURER' | 'ADMIN';
export type AdmissionMethod = 'THPT' | 'HOC_BA' | 'DGNL' | 'TUYEN_THANG';
export type DocumentType = 'ADMISSION_DOC' | 'REGULATION' | 'ANNOUNCEMENT' | 'LECTURE_SLIDE';
export type AccessScope = 'PUBLIC_ADMISSION' | 'SCHOOL_WIDE' | 'FACULTY' | 'COURSE';
export type DocumentStatus = 'PENDING' | 'PROCESSING' | 'READY' | 'FAILED';
export type ChatMode = 'ADMISSION' | 'ACADEMIC';
export type ChatMessageRole = 'USER' | 'ASSISTANT';
export type Likelihood = 'AN_TOAN' | 'KHA_NANG_CAO' | 'CANH_TRANH';
export type LetterGradeTarget = 'A+' | 'A' | 'B+' | 'B' | 'C+' | 'C' | 'D+' | 'D';

export type NavTab =
  | 'chat'
  | 'admissions'
  | 'slides'
  | 'documents'
  | 'academics-admin'
  | 'users-rbac'
  | 'analytics';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  studentCode: string | null;
  facultyId: string | null;
  majorId: string | null;
  cohortYear: number | null;
  faculty: { code: string; name: string } | null;
  major: { code: string; name: string; requiredCredits: number } | null;
}

export interface AuthTokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: string | number;
  user: AuthUser;
}

export interface Major {
  id: string;
  code: string;
  name: string;
  requiredCredits: number;
  tuitionPerYearVnd: number | null;
  annualQuota: number | null;
  description: string | null;
  faculty: {
    code: string;
    name: string;
  };
}

export interface AdmissionScore {
  id: string;
  year: number;
  method: AdmissionMethod;
  subjectCombination: string;
  cutoffScore: number | string;
  scaleMax: number | string;
  note: string | null;
  major: {
    code: string;
    name: string;
    faculty: {
      code: string;
      name: string;
    };
  };
}

export interface TrendPoint {
  year: number;
  cutoffScore: number;
  scaleMax: number;
  note: string | null;
}

export interface AdmissionTrendsResponse {
  major: {
    code: string;
    name: string;
    facultyName: string;
    annualQuota: number | null;
    tuitionPerYearVnd: number | null;
  };
  method: AdmissionMethod;
  combination: string;
  points: TrendPoint[];
  deltaFromPrevious: number | null;
  minScore: number | null;
  maxScore: number | null;
}

export interface EligibleMajor {
  majorCode: string;
  majorName: string;
  facultyName: string;
  year: number;
  method: AdmissionMethod;
  subjectCombination: string;
  cutoffScore: number;
  scaleMax: number;
  margin: number;
  likelihood: Likelihood;
  likelihoodPercent: number;
  annualQuota: number | null;
}

export interface SuggestMajorsResponse {
  query: {
    score: number;
    combination: string;
    year: number;
    method: AdmissionMethod;
  };
  eligible: EligibleMajor[];
}

export interface StudentCourse {
  enrollmentId: string;
  semester: string;
  status: 'ENROLLED' | 'COMPLETED' | 'DROPPED';
  courseId: string;
  courseCode: string;
  courseName: string;
  credits: number;
  facultyCode: string;
  facultyName: string;
  lecturerName: string | null;
}

export interface SemesterSummary {
  semester: string;
  creditsAttempted: number;
  creditsEarned: number;
  gpa4: number;
}

export interface TranscriptGrade {
  id: string;
  semester: string;
  courseCode: string;
  courseName: string;
  credits: number;
  midtermScore: number | null;
  finalScore: number | null;
  totalScore10: number;
  gpa4: number;
  letterGrade: string;
  isCountedInGpa: boolean;
}

export interface TranscriptResponse {
  student: {
    fullName: string;
    studentCode: string | null;
    major: { code: string; name: string; requiredCredits: number } | null;
  };
  summary: {
    cumulativeGpa4: number;
    completedCredits: number;
    requiredCredits: number;
    remainingCredits: number;
    bySemester: SemesterSummary[];
  };
  grades: TranscriptGrade[];
}

export interface SimulateGpaResponse {
  courseCode: string;
  courseName: string;
  credits: number;
  currentGrade: string;
  currentGpa4: number;
  targetGrade: LetterGradeTarget;
  targetGpa4: number;
  currentCumulativeGpa4: number;
  projectedCumulativeGpa4: number;
  gpaDelta: number;
}

export interface CitationItem {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  originalFilename: string;
  pageNumber: number | null;
  slideNumber: number | null;
  sectionHeading: string | null;
  citationLabel: string;
  score: number;
  snippet: string;
}

export interface CitationDetailResponse {
  citation: {
    chunkId: string;
    documentId: string;
    documentTitle: string;
    originalFilename: string;
    docType: DocumentType;
    accessScope: AccessScope;
    chunkIndex: number;
    content: string;
    pageNumber: number | null;
    slideNumber: number | null;
    sectionHeading: string | null;
    metadata: Record<string, unknown>;
    citationLabel: string;
  };
}

export interface ToolEventPayload {
  name: string;
  summary: string;
  data?: unknown;
}

export interface ChatMetaEvent {
  sessionId: string;
  mode: ChatMode;
  cacheHit: boolean;
}

export interface ChatDoneEvent {
  sessionId: string;
  messageId: string;
  ttftMs: number;
  totalLatencyMs: number;
  cacheHit: boolean;
  rerankerFallback: boolean;
  toolsInvoked: string[];
  blocked: boolean;
}

export interface ChatErrorEvent {
  code: string;
  message: string;
}

export interface ChatSession {
  id: string;
  title: string;
  mode: ChatMode;
  createdAt: string;
  updatedAt: string;
}

export interface StoredChatMessage {
  id: string;
  role: ChatMessageRole;
  content: string;
  citations: CitationItem[];
  toolCalls: ToolEventPayload[];
  createdAt: string;
}

export interface ChatMessagesResponse {
  session: ChatSession;
  messages: StoredChatMessage[];
}

export interface DocumentSummary {
  id: string;
  title: string;
  originalFilename: string;
  docType: DocumentType;
  accessScope: AccessScope;
  facultyId: string | null;
  courseId: string | null;
  version: number;
  status: DocumentStatus;
  progressPercent: number;
  chunkCount: number;
  errorMessage: string | null;
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentProgressEvent {
  documentId: string;
  status: DocumentStatus;
  stage: string;
  progressPercent: number;
  chunkCount: number;
  errorMessage: string | null;
  updatedAt: string;
}

export interface AdminFacultyMeta {
  id: string;
  code: string;
  name: string;
}

export interface AdminCourseMeta {
  id: string;
  code: string;
  name: string;
  facultyId: string;
  lecturerId: string | null;
}

export interface AdminMetadataResponse {
  faculties: AdminFacultyMeta[];
  courses: AdminCourseMeta[];
}

export interface BenchmarkReport {
  generatedAt: string;
  datasetSize: number;
  recallAt5: {
    vectorOnly: number;
    hybridRrf: number;
    hybridRerank: number;
  };
  latency: {
    cacheMissAvgMs: number;
    cacheHitAvgMs: number;
    cacheMissAvgTtftMs: number;
    cacheHitAvgTtftMs: number;
  };
  security: {
    injectionTotal: number;
    injectionBlocked: number;
    injectionBlockRate: number;
    rbacTotal: number;
    rbacPassed: number;
    rbacIsolationRate: number;
  };
  toolRoutingAccuracy: number;
}

export interface AnalyticsOverviewResponse {
  documents: {
    total: number;
    ready: number;
    processing: number;
    failed: number;
    totalChunks: number;
    totalSizeBytes: number;
  };
  performance: {
    totalQueries: number;
    avgTtftMs: number;
    p50LatencyMs: number;
    p95LatencyMs: number;
    cacheHitRate: number;
    cacheHits: number;
    cacheTotal: number;
    rerankerFallbackRate: number;
    blockedInjections: number;
  };
  benchmark: BenchmarkReport | null;
}

export interface DlqJob {
  jobId: string;
  name: string;
  data: {
    documentId: string;
    version: number;
    failedReason?: string;
    attemptsMade?: number;
    failedAt?: string;
  };
  timestamp: number;
}

export interface UpsertScoreInput {
  majorCode: string;
  year: number;
  method: AdmissionMethod;
  subjectCombination: string;
  cutoffScore: number;
  scaleMax?: number;
  note?: string;
}

export interface ListResponse<T> {
  data: T[];
  total: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ManagedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  studentCode: string | null;
  facultyId: string | null;
  majorId: string | null;
  cohortYear: number | null;
  isActive: boolean;
  createdAt: string;
  faculty: { id: string; code: string; name: string } | null;
  major: { id: string; code: string; name: string } | null;
}

export type PermissionModule =
  | 'ACCOUNTS'
  | 'ROLES_MATRIX'
  | 'FACULTIES_MAJORS'
  | 'COURSES_ENROLLMENTS'
  | 'DOCUMENTS_RAG'
  | 'ADMISSIONS'
  | 'GRADES'
  | 'ANALYTICS_DLQ';

export interface RolePermissionRow {
  id?: string;
  role: UserRole;
  module: PermissionModule;
  canView: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}

export interface ManagedFaculty {
  id: string;
  code: string;
  name: string;
  createdAt: string;
  _count: {
    majors: number;
    courses: number;
    users: number;
  };
}

export interface ManagedMajor {
  id: string;
  code: string;
  name: string;
  facultyId: string;
  requiredCredits: number;
  tuitionPerYearVnd: number | null;
  annualQuota: number | null;
  description: string | null;
  faculty: {
    id: string;
    code: string;
    name: string;
  };
}

export interface ManagedCourse {
  id: string;
  code: string;
  name: string;
  credits: number;
  facultyId: string;
  lecturerId: string | null;
  faculty: {
    id: string;
    code: string;
    name: string;
  };
  lecturer: {
    id: string;
    fullName: string;
    email: string;
  } | null;
  _count: {
    enrollments: number;
    documents: number;
  };
}

export interface CourseEnrollmentItem {
  id: string;
  semester: string;
  status: 'ENROLLED' | 'COMPLETED' | 'DROPPED';
  student: {
    id: string;
    fullName: string;
    email: string;
    studentCode: string | null;
    faculty: { code: string; name: string } | null;
  };
}
