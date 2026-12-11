import { db } from './index';
import { avaOpenlms } from './schema';
import { eq } from 'drizzle-orm';

async function main() {
  console.log(
    '🌱 Semeando credenciais Moodle (64-char Conduit tokens) a partir de variáveis de ambiente na tabela ava_openlms...',
  );

  const data = [
    {
      unidadeEns: 'UniEVANGÉLICA',
      urlSandbox: 'unievangelica-sandbox.myopenlms.net',
      tokenSandbox: process.env.OPENLMS_TOKEN_UNIEVANGELICA_SANDBOX || '',
      urlProd: 'avagrad.unievangelica.edu.br',
      tokenProd: process.env.OPENLMS_TOKEN_UNIEVANGELICA_PROD || '',
      status: true,
    },
    {
      unidadeEns: 'EaD',
      urlSandbox: 'avaead-unievangelica-sandbox.myopenlms.net',
      tokenSandbox: process.env.OPENLMS_TOKEN_EAD_SANDBOX || '',
      urlProd: 'avaead.unievangelica.edu.br',
      tokenProd: process.env.OPENLMS_TOKEN_EAD_PROD || '',
      status: true,
    },
    {
      unidadeEns: 'Ead_Unievangelica',
      urlSandbox: 'avaead-unievangelica-sandbox.myopenlms.net',
      tokenSandbox: process.env.OPENLMS_TOKEN_EAD_SANDBOX || '',
      urlProd: 'avaead.unievangelica.edu.br',
      tokenProd: process.env.OPENLMS_TOKEN_EAD_PROD || '',
      status: true,
    },
    {
      unidadeEns: 'FAEGO',
      urlSandbox: 'faceg-sandbox.myopenlms.net',
      tokenSandbox: process.env.OPENLMS_TOKEN_FAEGO_SANDBOX || '',
      urlProd: 'ava.uniego.edu.br',
      tokenProd: process.env.OPENLMS_TOKEN_FAEGO_PROD || '',
      status: true,
    },
    {
      unidadeEns: 'RAÍZES',
      urlSandbox: 'raizes-sandbox.myopenlms.net',
      tokenSandbox: process.env.OPENLMS_TOKEN_RAIZES_SANDBOX || '',
      urlProd: 'ava.faculdaderaizes.edu.br',
      tokenProd: process.env.OPENLMS_TOKEN_RAIZES_PROD || '',
      status: true,
    },
    {
      unidadeEns: 'RAIZES',
      urlSandbox: 'raizes-sandbox.myopenlms.net',
      tokenSandbox: process.env.OPENLMS_TOKEN_RAIZES_SANDBOX || '',
      urlProd: 'ava.faculdaderaizes.edu.br',
      tokenProd: process.env.OPENLMS_TOKEN_RAIZES_PROD || '',
      status: true,
    },
    {
      unidadeEns: 'EEFN',
      urlSandbox: 'colegiosaee-sandbox.myopenlms.net',
      tokenSandbox: process.env.OPENLMS_TOKEN_EEFN_SANDBOX || '',
      urlProd: 'ava.aee.edu.br',
      tokenProd: process.env.OPENLMS_TOKEN_EEFN_PROD || '',
      status: true,
    },
  ];

  for (const item of data) {
    if (!item.tokenSandbox && !item.tokenProd) {
      console.warn(
        `[SEED] Tokens Moodle ausentes nas variáveis de ambiente para "${item.unidadeEns}". Pulando.`,
      );
      continue;
    }
    try {
      const existing = await db
        .select()
        .from(avaOpenlms)
        .where(eq(avaOpenlms.unidadeEns, item.unidadeEns));
      if (existing.length > 0) {
        await db
          .update(avaOpenlms)
          .set(item)
          .where(eq(avaOpenlms.unidadeEns, item.unidadeEns));
        console.log(
          `[SEED] Atualizadas credenciais para a unidade: "${item.unidadeEns}"`,
        );
      } else {
        await db.insert(avaOpenlms).values(item);
        console.log(
          `[SEED] Inseridas credenciais para a unidade: "${item.unidadeEns}"`,
        );
      }
    } catch (e: any) {
      console.error(`Erro ao semear "${item.unidadeEns}":`, e.message);
    }
  }

  console.log('✅ Semeamento de credenciais Moodle concluído!');
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
