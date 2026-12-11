import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ImportBookingItemDto {
  @IsString()
  matricula: string;

  @IsString()
  campus: string;

  @IsString()
  dataProva: string;

  @IsString()
  horaInicio: string;

  @IsString()
  periodo: string;

  @IsString()
  disciplinas: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  nome?: string;

  @IsOptional()
  @IsString()
  email?: string;
}

export class ImportBookingsDto {
  @IsArray()
  @ArrayMaxSize(10000)
  @ValidateNested({ each: true })
  @Type(() => ImportBookingItemDto)
  bookings: ImportBookingItemDto[];
}
