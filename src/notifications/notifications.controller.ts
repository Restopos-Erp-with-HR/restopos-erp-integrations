import { Body, Controller, Get, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { EmailQueueService } from './email-queue.service';
import { QueueEmailDto } from './dto/email.dto';
import { InternalTokenGuard } from './internal-token.guard';

@ApiTags('internal-notifications')
@Controller('internal/notifications/email')
@UseGuards(InternalTokenGuard)
@ApiHeader({ name: 'x-internal-token', required: true, description: 'Shared secret for trusted internal services.' })
export class NotificationsController {
  constructor(private readonly queue: EmailQueueService) {}

  @Post()
  @ApiOperation({ summary: 'Queue an email for asynchronous delivery.' })
  enqueue(@Body() dto: QueueEmailDto) {
    return this.queue.enqueue(dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Read delivery status for an internal notification ID.' })
  async status(@Param('id') id: string) {
    const status = await this.queue.getStatus(id);
    if (!status) throw new NotFoundException('Notification not found');
    return status;
  }
}
