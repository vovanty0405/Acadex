import type { Request, Response } from 'express';
import { getAuthenticatedContext } from '../../shared/middlewares/auth.middleware';
import type { LoginBody, LogoutBody, RefreshBody } from './auth.schema';
import type { AuthService } from './auth.service';

export class AuthController {
  constructor(private readonly service: AuthService) {}

  login = async (req: Request, res: Response): Promise<void> => {
    const body = req.validated.body as LoginBody;
    const result = await this.service.login(body.email, body.password);
    res.status(200).json(result);
  };

  refresh = async (req: Request, res: Response): Promise<void> => {
    const body = req.validated.body as RefreshBody;
    const result = await this.service.refresh(body.refreshToken);
    res.status(200).json(result);
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const body = req.validated.body as LogoutBody;
    await this.service.logout(ctx.userId, body.refreshToken);
    res.status(200).json({ message: 'Logged out successfully' });
  };

  me = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const user = await this.service.getMe(ctx.userId);
    res.status(200).json({ user });
  };
}
