import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { EmailQueueService } from './email-queue.service';
import { InternalTokenGuard } from './internal-token.guard';
import { NotificationsController } from './notifications.controller';

@Module({
  imports: [HttpModule],
  controllers: [NotificationsController],
  providers: [EmailQueueService, InternalTokenGuard],
  exports: [EmailQueueService],
})
export class NotificationsModule {}
