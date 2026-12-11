import { db } from './index';
import { users } from './schema';
import { eq } from 'drizzle-orm';
import * as bcrypt from 'bcryptjs';

export async function hashPassword(password: string): Promise<string> {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('reset.ts não pode ser executado em ambiente de produção.');
  }

  const targetEmail = process.env.RESET_USER_EMAIL?.trim();
  const rawPassword = process.env.RESET_USER_PASSWORD?.trim();
  if (!targetEmail || !rawPassword) {
    throw new Error(
      'As variáveis de ambiente RESET_USER_EMAIL e RESET_USER_PASSWORD são obrigatórias para executar o reset.',
    );
  }

  console.log(`Resetando senha para ${targetEmail}...`);
  const newPassword = await hashPassword(rawPassword);

  await db
    .update(users)
    .set({ password: newPassword })
    .where(eq(users.email, targetEmail));

  console.log(`Senha atualizada com sucesso para ${targetEmail}!`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
