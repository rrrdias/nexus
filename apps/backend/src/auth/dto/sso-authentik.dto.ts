import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class SsoAuthentikDto {
  @IsString({ message: 'idToken OIDC deve ser uma string.' })
  @IsNotEmpty({ message: 'idToken OIDC é obrigatório.' })
  idToken!: string;

  @IsOptional()
  @IsString({ message: 'accessToken OIDC deve ser uma string.' })
  accessToken?: string;
}
