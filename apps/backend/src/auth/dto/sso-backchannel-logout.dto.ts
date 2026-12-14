import { IsNotEmpty, IsString } from 'class-validator';

export class SsoBackchannelLogoutDto {
  @IsString({ message: 'logout_token OIDC deve ser uma string.' })
  @IsNotEmpty({ message: 'logout_token OIDC é obrigatório.' })
  logout_token!: string;
}
