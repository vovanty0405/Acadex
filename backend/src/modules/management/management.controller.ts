import type { Request, Response } from 'express';
import { getAuthenticatedContext } from '../../shared/middlewares/auth.middleware';
import type {
  AddEnrollmentBody,
  CreateCourseBody,
  CreateFacultyBody,
  CreateMajorBody,
  CreateUserBody,
  ListCoursesAdminQuery,
  ListUsersQuery,
  UpdateCourseBody,
  UpdateFacultyBody,
  UpdateMajorBody,
  UpdatePermissionsBody,
  UpdateUserBody,
  UuidIdParam,
} from './management.schema';
import type { ManagementService } from './management.service';

export class ManagementController {
  constructor(private readonly service: ManagementService) {}

  listUsers = async (req: Request, res: Response): Promise<void> => {
    const result = await this.service.listUsers(req.validated.query as ListUsersQuery);
    res.status(200).json(result);
  };

  createUser = async (req: Request, res: Response): Promise<void> => {
    const user = await this.service.createUser(req.validated.body as CreateUserBody);
    res.status(201).json({ user });
  };

  updateUser = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated.params as UuidIdParam;
    const user = await this.service.updateUser(params.id, req.validated.body as UpdateUserBody);
    res.status(200).json({ user });
  };

  deleteUser = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const params = req.validated.params as UuidIdParam;
    await this.service.deleteUser(ctx, params.id);
    res.status(200).json({ message: 'Đã xóa tài khoản' });
  };

  getPermissions = async (_req: Request, res: Response): Promise<void> => {
    const data = await this.service.getPermissions();
    res.status(200).json({ data });
  };

  updatePermissions = async (req: Request, res: Response): Promise<void> => {
    const data = await this.service.updatePermissions(
      req.validated.body as UpdatePermissionsBody,
    );
    res.status(200).json({ data, message: 'Đã lưu ma trận phân quyền RBAC' });
  };

  listFaculties = async (_req: Request, res: Response): Promise<void> => {
    const data = await this.service.listFaculties();
    res.status(200).json({ data, total: data.length });
  };

  createFaculty = async (req: Request, res: Response): Promise<void> => {
    const faculty = await this.service.createFaculty(req.validated.body as CreateFacultyBody);
    res.status(201).json({ faculty });
  };

  updateFaculty = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated.params as UuidIdParam;
    const faculty = await this.service.updateFaculty(
      params.id,
      req.validated.body as UpdateFacultyBody,
    );
    res.status(200).json({ faculty });
  };

  deleteFaculty = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated.params as UuidIdParam;
    await this.service.deleteFaculty(params.id);
    res.status(200).json({ message: 'Đã xóa Khoa' });
  };

  listMajors = async (_req: Request, res: Response): Promise<void> => {
    const data = await this.service.listMajors();
    res.status(200).json({ data, total: data.length });
  };

  createMajor = async (req: Request, res: Response): Promise<void> => {
    const major = await this.service.createMajor(req.validated.body as CreateMajorBody);
    res.status(201).json({ major });
  };

  updateMajor = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated.params as UuidIdParam;
    const major = await this.service.updateMajor(
      params.id,
      req.validated.body as UpdateMajorBody,
    );
    res.status(200).json({ major });
  };

  deleteMajor = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated.params as UuidIdParam;
    await this.service.deleteMajor(params.id);
    res.status(200).json({ message: 'Đã xóa Ngành đào tạo' });
  };

  listCourses = async (req: Request, res: Response): Promise<void> => {
    const result = await this.service.listCourses(req.validated.query as ListCoursesAdminQuery);
    res.status(200).json(result);
  };

  createCourse = async (req: Request, res: Response): Promise<void> => {
    const course = await this.service.createCourse(req.validated.body as CreateCourseBody);
    res.status(201).json({ course });
  };

  updateCourse = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated.params as UuidIdParam;
    const course = await this.service.updateCourse(
      params.id,
      req.validated.body as UpdateCourseBody,
    );
    res.status(200).json({ course });
  };

  deleteCourse = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated.params as UuidIdParam;
    await this.service.deleteCourse(params.id);
    res.status(200).json({ message: 'Đã xóa Học phần' });
  };

  listCourseEnrollments = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated.params as UuidIdParam;
    const data = await this.service.listCourseEnrollments(params.id);
    res.status(200).json({ data, total: data.length });
  };

  addCourseEnrollment = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const params = req.validated.params as UuidIdParam;
    const enrollment = await this.service.addCourseEnrollment(
      ctx,
      params.id,
      req.validated.body as AddEnrollmentBody,
    );
    res.status(201).json({ enrollment });
  };

  removeEnrollment = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const params = req.validated.params as UuidIdParam;
    await this.service.removeEnrollment(ctx, params.id);
    res.status(200).json({ message: 'Đã gỡ sinh viên khỏi học phần' });
  };
}
