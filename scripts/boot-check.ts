import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';

async function main() {
  try {
    const app = await NestFactory.createApplicationContext(AppModule);
    console.log('boot ok');
    await app.close();
    process.exit(0);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('boot failed:', msg);
    process.exit(1);
  }
}

main();
