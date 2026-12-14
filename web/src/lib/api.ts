import { apiHeaders, apiUrl, isNative } from './native.ts';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
  /** The request never reached the server, or the server is down. */
  get offline() {
    return this.status === 0 || this.status >= 500;
  }
}

export async function api<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    const isBlob = body instanceof Blob;
    res = await fetch(apiUrl(url), {
      method,
      credentials: isNative ? 'omit' : 'same-origin',
      headers: { ...apiHeaders(), ...(body === undefined ? {} : { 'content-type': isBlob ? body.type : 'application/json' }) },
      body: body === undefined ? undefined : isBlob ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'network');
  }
  if (!res.ok) {
    let code = 'error';
    try {
      code = (await res.json()).error ?? code;
    } catch {
      /* not json */
    }
    throw new ApiError(res.status, code);
  }
  return res.json() as Promise<T>;
}

const MESSAGES: Record<string, string> = {
  network: 'اینترنت وصل نیست. دوباره امتحان کن.',
  wrong_credentials: 'نام کاربری یا رمز درست نیست.',
  username_taken: 'این نام کاربری قبلاً گرفته شده.',
  invalid_invite: 'این کد دعوت درست نیست.',
  nest_full: 'این آشیونه دو نفره‌ست و پر شده.',
  nest_creation_closed: 'آشیونه قبلاً ساخته شده. با کد دعوت وارد شو.',
  too_many_attempts: 'تلاش‌ها زیاد شد. یه ربع دیگه امتحان کن.',
  invalid: 'یه چیزی درست وارد نشده.',
  not_an_image: 'این فایل عکس نیست.',
  too_large: 'فایل خیلی بزرگه.',
  invalid_code: 'کد درست نیست یا منقضی شده. یه کد تازه از همسرت بگیر.',
  no_partner: 'هنوز همسرت به آشیونه نپیوسته.',
};

export function errorText(err: unknown): string {
  if (err instanceof ApiError) return MESSAGES[err.code] ?? (err.offline ? MESSAGES.network : 'یه مشکلی پیش اومد.');
  return 'یه مشکلی پیش اومد.';
}
