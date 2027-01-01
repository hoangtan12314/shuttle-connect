import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { DiscardUnfinishedSignUpUseCase } from '../../application/auth';
import { DiscardUnfinishedSignUpDto } from '../dtos/auth';
import { Public } from '../guard/public.decorator';
import { ValidateBodyPipe } from '../pipes';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(DiscardUnfinishedSignUpUseCase)
    private readonly discardUnfinishedSignUp: DiscardUnfinishedSignUpUseCase,
  ) {}

  // Public: the caller is half way through signing up. Always the same empty success.
  @Public()
  @Post('discard-unfinished-sign-up')
  @HttpCode(200)
  async discard(
    @Body(new ValidateBodyPipe(DiscardUnfinishedSignUpDto)) dto: DiscardUnfinishedSignUpDto,
  ): Promise<void> {
    await this.discardUnfinishedSignUp.execute(dto.email);
  }
}
