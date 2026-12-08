import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterDto } from './register.dto';

async function invalidFields(body: object): Promise<string[]> {
  const errors = await validate(plainToInstance(RegisterDto, body));
  return errors.map((error) => error.property);
}

describe('RegisterDto', () => {
  it('accepts a valid email and a 12 character password', async () => {
    await expect(
      invalidFields({ email: 'new@area.dev', password: 'a'.repeat(12) }),
    ).resolves.toEqual([]);
  });

  it.each([
    [
      'an invalid email',
      { email: 'not-an-email', password: 'a'.repeat(12) },
      'email',
    ],
    [
      'a password of 11 characters',
      { email: 'new@area.dev', password: 'a'.repeat(11) },
      'password',
    ],
    [
      'a password of 73 characters',
      { email: 'new@area.dev', password: 'a'.repeat(73) },
      'password',
    ],
    ['a missing password', { email: 'new@area.dev' }, 'password'],
  ])('refuses %s', async (_, body, field) => {
    await expect(invalidFields(body)).resolves.toEqual([field]);
  });
});
