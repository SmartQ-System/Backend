
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Attempting to connect to DB...');
  try {
    await prisma.$connect();
    console.log('Successfully connected to DB!');
    const users = await prisma.user.count();
    console.log(`User count: ${users}`);
  } catch (error) {
    console.error('Failed to connect:', error);
  } finally {
    await prisma.$disconnect();
  }
}

main();
