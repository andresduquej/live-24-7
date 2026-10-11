import { adminConfig } from "@/server/auth";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  "1": "Contraseña incorrecta.",
  limite: "Demasiados intentos. Espera 15 minutos.",
  servicio: "El servicio no está disponible. Intenta de nuevo en unos minutos.",
};

export default async function Login({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  const { enabled } = adminConfig();
  return (
    <main className="store admin">
      <h1>Panel Live 24-7</h1>
      {!enabled ? (
        <p>El panel no está configurado. Ejecuta <code>bash scripts/crear-admin.sh</code>.</p>
      ) : (
        <form method="post" action="/api/admin/login" className="form">
          <label>
            Contraseña
            <input type="password" name="password" autoComplete="current-password" required />
          </label>
          {e && ERRORS[e] && <p className="err" role="alert">{ERRORS[e]}</p>}
          <button className="cta" type="submit">Entrar</button>
        </form>
      )}
    </main>
  );
}
