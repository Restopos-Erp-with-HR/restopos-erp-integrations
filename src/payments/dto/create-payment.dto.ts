import { Type } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class TapCustomerDto {
  @IsString()
  @MaxLength(80)
  firstName!: string;

  @IsString()
  @MaxLength(80)
  lastName!: string;

  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phoneCountryCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phoneNumber?: string;
}

export class CreateTapChargeDto {
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.1)
  amount!: number;

  @IsString()
  @Length(3, 3)
  @Matches(/^[A-Z]{3}$/)
  currency!: string;

  @IsString()
  @MaxLength(120)
  orderId!: string;

  @IsUrl({ require_tld: true })
  @MaxLength(500)
  redirectUrl!: string;

  @IsUrl({ require_tld: true })
  @MaxLength(500)
  webhookUrl!: string;

  @ValidateNested()
  @Type(() => TapCustomerDto)
  customer!: TapCustomerDto;
}

export class CreateMoyasarIntentDto {
  @IsInt()
  @Min(100)
  amount!: number;

  @IsString()
  @Length(3, 3)
  @Matches(/^[A-Z]{3}$/)
  currency!: string;

  @IsString()
  @MaxLength(8000)
  description!: string;

  @IsOptional()
  @IsUrl({ require_tld: true })
  @MaxLength(500)
  callbackUrl?: string;
}
