import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

type Errors = {
  email?: string;
  password?: string;
  confirmPassword?: string;
  form?: string;
};

const EMAIL_PATTERN = /^((?!\.)[\w\-_.]*[^.])(@\w+)(\.\w+(\.\w+)?[^.\W])$/gm;

export function RegisterPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('auth.register.title'));
  const { register } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  function validate(): Errors {
    const next: Errors = {};

    if (!email.trim()) {
      next.email = t('auth.errors.emailRequired');
    } else if (!EMAIL_PATTERN.test(email) || email.length > 250) {
      next.email = t('auth.errors.emailInvalid');
    }
    if (password.length < 12) {
      next.password = t('auth.errors.passwordTooShort');
    }
    if (password !== confirmPassword) {
      next.confirmPassword = t('auth.errors.passwordMismatch');
    }
    return next;
  }

  function focusFirstError(errs: Errors) {
    if (errs.email) {
      emailRef.current?.focus();
    } else if (errs.password) {
      passwordRef.current?.focus();
    } else if (errs.confirmPassword) {
      confirmRef.current?.focus();
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clientErrors = validate();
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      focusFirstError(clientErrors);
    }
    setErrors({});
    setLoading(true);
    try {
      const response = await register(email, password);

      if (response.ok) {
        navigate('/register/check-email', { state: { email } });
      } else if (response.status === 409) {
        const errs = { email: t('auth.errors.emailTaken') };
        setErrors(errs);
        focusFirstError(errs);
      } else if (response.status === 400) {
        setErrors({ form: t('auth.errors.invalidData') });
      } else {
        setErrors({ form: t('auth.errors.unknown') });
      }
    } catch {
      setErrors({ form: t('auth.errors.network') });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h1>{t('auth.register.title')}</h1>
      <p className='text-muted form_required'>{t('common.requiredFields')}</p>
      <form className='form' onSubmit={handleSubmit} noValidate>
        <div className='field'>
          <label htmlFor='register-email' className='field_label'>
            {t('auth.register.email')}
          </label>
          <input
            ref={emailRef}
            id='register-email'
            className='input'
            type='email'
            autoComplete='email'
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? 'register-email-error' : undefined}
          />
          {errors.email && (
            <p id='register-email-error' className='field_error'>
              {errors.email}
            </p>
          )}
        </div>
        <div className='field'>
          <label htmlFor='register-password' className='field__label'>
            {t('auth.register.password')}
          </label>
          <input
            ref={passwordRef}
            id='register-password'
            className='input'
            type='password'
            autoComplete='new-password'
            maxLength={72}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={
              errors.password
                ? 'register-password-hint register-password-error'
                : 'register-password-hint'
            }
          />
          <p id='register-password-hint' className='field__hint'>
            {t('auth.register.passwordHint')}
          </p>
          {errors.password && (
            <p id='register-password-error' className='field__error'>
              {errors.password}
            </p>
          )}
        </div>

        <div className='field'>
          <label htmlFor='register-confirm' className='field_label'>
            {t('auth.register.confirmPassword')}
          </label>
          <input
            ref={confirmRef}
            id='register-confirm'
            className='input'
            type='password'
            autoComplete='new-password'
            maxLength={72}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            aria-invalid={errors.confirmPassword ? true : undefined}
            aria-describedby={
              errors.confirmPassword ? 'register-confirm-error' : undefined
            }
          />
          {errors.confirmPassword && (
            <p id='register-confirm-error' className='field_error'>
              {errors.confirmPassword}
            </p>
          )}
        </div>

        {errors.form && (
          <p className='alert' role='alert'>
            {errors.form}
          </p>
        )}

        <button type='submit' className='btn btn-primary' disabled={loading}>
          {loading ? t('auth.register.submitting') : t('auth.register.submit')}
        </button>
      </form>

      <p className='card_footer'>
        {t('auth.register.hasAccount')}{' '}
        <Link to='/login'>{t('auth.register.loginLink')}</Link>
      </p>
    </div>
  );
}
