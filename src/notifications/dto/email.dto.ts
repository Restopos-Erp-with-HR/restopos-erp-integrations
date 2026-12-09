import { IsEmail, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class QueueEmailDto {
  @IsUUID()
  tenantId!: string;

  @IsEmail()
  @MaxLength(320)
  to!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  subject!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100_000)
  text?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500_000)
  html?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  idempotencyKey?: string;
}

export class EmailStatusQueryDto {
  @IsUUID()
  tenantId!: string;
}
