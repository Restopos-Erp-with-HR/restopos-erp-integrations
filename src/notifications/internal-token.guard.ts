import { CanActivate, ExecutionContext, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class InternalTokenGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.get<string>('internalApiToken');
    if (!expected) throw new ServiceUnavailableException('Internal API token is not configured.');
    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>();
    const supplied = request.headers['x-internal-token'];
    if (!supplied || supplied !== expected) throw new UnauthorizedException('Invalid internal service token.');
    return true;
  }
}
