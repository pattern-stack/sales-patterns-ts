import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // JOBS — Embedded worker mode (optional)
  // To run the job worker in-process (single-process deploy), add to AppModule imports:
  //   JobWorkerModule.forRoot({ mode: 'embedded' })
  // For standalone worker (separate process), use worker.ts at the project root.
  // See codegen.config.yaml jobs.worker_mode to toggle the documented default.


  const config = new DocumentBuilder()
    .setTitle('Dealbrain v2')
    .setDescription('CRM domain API — account, contact, opportunity + EAV.')
    .setVersion('0.1.0')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`Dealbrain v2 listening on :${port} — docs at /docs`);
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Failed to bootstrap', err);
  process.exit(1);
});
