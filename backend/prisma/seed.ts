import 'dotenv/config';
import { OrganizationRole, PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/config/crypto';

const prisma = new PrismaClient();

async function main() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? 'admin@noc.local').trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'Admin@123456';
  const adminName = process.env.SEED_ADMIN_NAME ?? 'Administrador NOC';

  const passwordHash = await hashPassword(adminPassword);

  const adminUser = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      isSuperAdmin: true,
      isActive: true,
    },
    create: {
      name: adminName,
      email: adminEmail,
      passwordHash,
      isSuperAdmin: true,
      isActive: true,
    },
  });

  const primaryOrg = await prisma.organization.upsert({
    where: { slug: 'noc-principal' },
    update: {},
    create: {
      name: 'NOC Principal Telecom',
      slug: 'noc-principal',
      asn: 'AS269999',
      primaryColor: '#0ea5e9',
      rfoPrefix: 'RFO',
      timezone: 'America/Sao_Paulo',
    },
  });

  const secondaryOrg = await prisma.organization.upsert({
    where: { slug: 'isp-regional' },
    update: {},
    create: {
      name: 'ISP Regional Exemplo',
      slug: 'isp-regional',
      asn: 'AS268888',
      primaryColor: '#10b981',
      rfoPrefix: 'RFO-REG',
      timezone: 'America/Sao_Paulo',
    },
  });

  for (const org of [primaryOrg, secondaryOrg]) {
    await prisma.organizationMember.upsert({
      where: {
        organizationId_userId: {
          organizationId: org.id,
          userId: adminUser.id,
        },
      },
      update: {
        role: OrganizationRole.OWNER,
        isActive: true,
      },
      create: {
        organizationId: org.id,
        userId: adminUser.id,
        role: OrganizationRole.OWNER,
        isActive: true,
      },
    });
  }

  // POPs e Recursos exemplo para visualizar o mapa imediatamente após migrate
  const existingPops = await prisma.pop.count({
    where: { organizationId: primaryOrg.id, deletedAt: null },
  });

  if (existingPops === 0) {
    const popCentro = await prisma.pop.create({
      data: {
        organizationId: primaryOrg.id,
        name: 'POP Matriz SP',
        code: 'POP-SP-01',
        city: 'São Paulo',
        state: 'SP',
        latitude: -23.55052,
        longitude: -46.633308,
        description: 'Core principal e borda BGP (exemplo)',
      },
    });

    const popSul = await prisma.pop.create({
      data: {
        organizationId: primaryOrg.id,
        name: 'POP Zona Sul',
        code: 'POP-SP-02',
        city: 'São Paulo',
        state: 'SP',
        latitude: -23.62834,
        longitude: -46.64092,
        description: 'POP de agregação FTTH/OLT (exemplo)',
      },
    });

    await prisma.networkResource.createMany({
      data: [
        {
          organizationId: primaryOrg.id,
          popId: popCentro.id,
          name: 'Borda BGP Principal',
          ipAddress: '1.1.1.1',
          resourceType: 'ROUTER',
          vendor: 'Huawei',
          model: 'NE40E',
          status: 'UP',
          notes: 'Recurso exemplo — ajuste para seu IP real de gerência',
        },
        {
          organizationId: primaryOrg.id,
          popId: popCentro.id,
          name: 'DNS Resolver NOC',
          ipAddress: '8.8.8.8',
          resourceType: 'SERVER',
          status: 'UP',
        },
        {
          organizationId: primaryOrg.id,
          popId: popSul.id,
          name: 'OLT GPON Sul-01',
          ipAddress: '10.10.20.1',
          resourceType: 'OLT',
          vendor: 'Huawei',
          model: 'MA5800-X7',
          status: 'UNKNOWN',
        },
      ],
    });
  }

  console.log('Seed concluído com sucesso.');
  console.log(`Super Admin: ${adminUser.email}`);
  console.log(`Empresas: ${primaryOrg.name} (${primaryOrg.slug}), ${secondaryOrg.name} (${secondaryOrg.slug})`);
}

main()
  .catch((error) => {
    console.error('Erro ao executar seed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
