import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { EmailQueueService } from './email-queue.service';
import { EmailStatusQueryDto, QueueEmailDto } from './dto/email.dto';
import { InternalTokenGuard } from './internal-token.guard';

@ApiTags('internal-notifications')
@Controller('internal/notifications/email')
@UseGuards(InternalTokenGuard)
@ApiHeader({
  name: 'x-internal-token',
  required: true,
  description: 'Shared secret for trusted internal services.',
})
export class NotificationsController {
  constructor(private readonly queue: EmailQueueService) {}

  @Post()
  @ApiOperation({ summary: 'Queue an email for asynchronous delivery.' })
  enqueue(@Body() dto: QueueEmailDto) {
    return this.queue.enqueue(dto);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Read aggregate email queue depth for internal monitoring.' })
  stats() {
    return this.queue.getStats();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Read delivery status for an internal notification ID.' })
  async status(@Param('id') id: string, @Query() query: EmailStatusQueryDto) {
    if (!query.tenantId) throw new BadRequestException('tenantId is required.');
    const status = await this.queue.getStatus(id, query.tenantId);
    if (!status) throw new NotFoundException('Notification not found');
    return status;
  }
}
