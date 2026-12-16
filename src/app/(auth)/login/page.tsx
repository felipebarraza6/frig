"use client";

import { useState, useEffect, useCallback, useRef, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSessionStore, normalizeDashboardRoute } from "@/lib/store/session";
import { loginComplete, forgotPassword, setInitialPassword } from "@/lib/api/auth";
import { fetchLandingConfig, fetchMagicLogin } from "@/lib/api/checkout";
import { fetchFrontendConfig } from "@/lib/api/frontend-config";
import {
  fetchBranchTheme,
  fetchPublicLoginTheme,
  fetchPublicLoginThemeByHost,
  applyThemeConfig,
} from "@/lib/api/branches";
import type { BranchThemeConfig } from "@/lib/types";
import { saveSession } from "@/lib/api/session-storage";
import { pickDefaultBranchId, reconcileStoredBranch } from "@/lib/branch-session";
import { cn } from "@/lib/utils";
import { FRIG_IDENTITY_STYLE, FRIG_REPO_URL, setTenantFavicon } from "@/lib/frig-identity";
import { FrigWordmarkMatrix } from "@/components/landing/frig-wordmark-matrix";
import { HeroPlexus } from "@/components/landing/hero-plexus";
import { BrandLogo } from "@/components/brand-logo";
import { LANDING_USE_CASES } from "@/content/landing";
import type { LandingUseCase } from "@/content/landing";
import type { LoginCompleteResponse } from "@/lib/types";
import { forgotPasswordBody, recoverLoginSlug, rememberLoginSlug } from "@/lib/login-slug";
import { SPONSORED_SLUGS } from "@/lib/sponsors";
import { SponsorBadge } from "@/components/sponsor-badge";
import {
  findDemoCredentials,
  type DemoUseCaseCredentials,
} from "@/lib/demo-login";
import { useApp } from "@/lib/app-context";
import { useEntryTransition } from "@/lib/store/entry-transition";
import { greetingNameFor, isFirstAccess, markWelcomeSeen } from "@/lib/entry-welcome";
import { Clock, Copy, KeyRound, Loader2 } from "lucide-react";


function getHomeRouteForUser(
  user: {
    is_superuser?: boolean;
    type_user?: string;
    branch_assignments?: { branch_id?: string | number; role_code?: string }[];
  } | null,
  dashboard?: string | null,
): string {
  const home = normalizeDashboardRoute(dashboard);
  if (home) return home;
  if (!user) return "/dashboard";
  if (user.is_superuser || user.type_user === "ADM") return "/organization";
  const assignments = user.branch_assignments ?? [];
  const firstRole = assignments[0]?.role_code?.trim().toUpperCase();
  if (firstRole === "OWNER") return "/dashboard";
  if (firstRole === "ADMIN_LOCAL") return "/pos";
  if (firstRole === "CAJERO") return "/pos/terminal";
  if (firstRole === "WAITER" || firstRole === "MESERO") return "/pos/terminal";
  if (firstRole === "COCINERO" || firstRole === "COOK") return "/kds";
  return "/dashboard";
}

export default function LoginPage() {
  const router = useRouter();
  const { checkoutGroup } = useApp();
  const setSession = useSessionStore((s) => s.setSession);
  const setOwnedOrganizations = useSessionStore((s) => s.setOwnedOrganizations);
  const setFrontendConfig = useSessionStore((s) => s.setFrontendConfig);
  const setTheme = useSessionStore((s) => s.setTheme);

  const [mode, setMode] = useState<"login" | "forgot" | "set_password">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    // Aviso persistido por client.ts cuando una sesión expira (p. ej. demo).
    const notice = window.sessionStorage.getItem("frig.auth_notice");
    if (notice) window.sessionStorage.removeItem("frig.auth_notice");
    return notice;
  });
  const [loading, setLoading] = useState(false);
  // Remonta el mensaje de error para re-disparar el shake en cada intento.
  const [errorKey, setErrorKey] = useState(0);
  const beginEntry = useEntryTransition((s) => s.begin);
  const arriveEntry = useEntryTransition((s) => s.arrive);
  const finishEntry = useEntryTransition((s) => s.finish);

  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);

  // El fondo participa en cada cambio de modo: los nodos hacen una ola
  // que cubre la pantalla y decae revelando el nuevo formulario.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("frig:matrix-sweep"));
  }, [mode, forgotSent]);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [setPasswordError, setSetPasswordError] = useState<string | null>(null);
  const [setPasswordLoading, setSetPasswordLoading] = useState(false);
  const [magicLoginResult, setMagicLoginResult] = useState<LoginCompleteResponse | null>(null);

  // Login personalizado por sucursal: branding público según el dominio
  // (by-host) o según ?branch=<slug>. Sin branding (p. ej. localhost) se
  // mantiene la marca FRIG por defecto.
  const [brandTheme, setBrandTheme] = useState<BranchThemeConfig | null>(null);
  // Ref para leer la marca dentro de completeLogin sin cambiar su identidad
  // (el efecto del magic-link depende de completeLogin y no debe repetirse).
  const brandThemeRef = useRef<BranchThemeConfig | null>(null);
  useEffect(() => {
    brandThemeRef.current = brandTheme;
  }, [brandTheme]);
  // Demo activa según ?branch=<slug> (catálogo local: nombre/color del banner).
  const [loginSlug] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return recoverLoginSlug(
      new URLSearchParams(window.location.search).get("branch"),
      Object.keys(SPONSORED_SLUGS),
    );
  });
  const [demoCase] = useState<LandingUseCase | null>(() => {
    if (!loginSlug) return null;
    return LANDING_USE_CASES.find((u) => u.slug === loginSlug) ?? null;
  });
  // Credenciales públicas desde landing-config (demo_user / demo_password).
  // Emparejamos por slug para no mostrar claves de otra demo al cambiar.
  const demoSlug = demoCase?.slug ?? null;
  const [demoCredsLoaded, setDemoCredsLoaded] = useState<{
    slug: string;
    creds: DemoUseCaseCredentials | null;
  } | null>(null);
  const demoCredentials =
    demoCredsLoaded?.slug === demoSlug ? demoCredsLoaded.creds : null;
  const demoCredentialsReady = demoCredsLoaded?.slug === demoSlug;
  const [copied, setCopied] = useState<"user" | "password" | null>(null);

  async function copyCredential(kind: "user" | "password", value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // clipboard no disponible: el texto igual es seleccionable
    }
  }

  function useDemoCredentials() {
    if (!demoCredentials) return;
    setEmail(demoCredentials.demoUser);
    setPassword(demoCredentials.demoPassword);
    setError(null);
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const slug = recoverLoginSlug(
        new URLSearchParams(window.location.search).get("branch"),
        Object.keys(SPONSORED_SLUGS),
      );
      // Persistir slug para que 401/logout vuelvan a /login/<slug> (marca).
      if (slug) rememberLoginSlug(slug);
      let theme = slug
        ? await fetchPublicLoginTheme(slug)
        : await fetchPublicLoginThemeByHost();
      // El branding del PROPIO Frig (frig.yggdra.cl, slug "frig") se trata
      // como identidad Frig: logo de cuadritos + cobre, nunca como tenant.
      const isFrigBranding =
        !!theme && (theme.app_name ?? "").toLowerCase().includes("frig");
      if (isFrigBranding) theme = null;
      if (cancelled) return;
      if (theme) {
        setBrandTheme(theme);
        applyThemeConfig(theme);
        // Favicon del tenant; sin favicon propio usa su logo del header.
        setTenantFavicon(theme.favicon, theme.logo);
      }
      // Título del documento con la marca resuelta (tenant o Frig).
      const name = isFrigBranding ? "FRIG" : theme?.app_name ?? "FRIG";
      document.title = `${name} — Iniciar sesión`;
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Credenciales demo: GET /public/landing-config/ (no public-login-theme).
  useEffect(() => {
    if (!demoSlug) return;
    let cancelled = false;
    (async () => {
      try {
        const config = await fetchLandingConfig(checkoutGroup);
        if (cancelled) return;
        setDemoCredsLoaded({
          slug: demoSlug,
          creds: findDemoCredentials(config.content?.use_cases, demoSlug),
        });
      } catch {
        if (!cancelled) {
          setDemoCredsLoaded({ slug: demoSlug, creds: null });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [checkoutGroup, demoSlug]);

  // Pulso de energía al intentar ingresar: la fogata responde.
  const [pulse, setPulse] = useState(false);
  function firePulse() {
    setPulse(true);
    window.setTimeout(() => setPulse(false), 750);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    firePulse();
    try {
      const res = await loginComplete({ email, password });
      await completeLogin(res);
    } catch (err) {
      finishEntry();
      setError(err instanceof Error ? err.message : "Error al iniciar sesión");
      setErrorKey((k) => k + 1);
    } finally {
      setLoading(false);
    }
  }

  /**
   * Flujo común tras obtener un payload de sesión (login con clave o canje
   * del magic-link de contratación): persistir token, cargar config/tema de
   * la sucursal y navegar al home que corresponda al rol.
   *
   * La capa de ingreso (EntryTransition) sube apenas la API acepta y cubre
   * todo el resto: config y tema en paralelo, escritura del store (que
   * remonta el árbol bajo el provider de queries) y la navegación. Antes la
   * animación vivía en el estado de esta página y ese remonte la borraba:
   * el usuario veía el login vacío hasta que la ruta nueva cargaba.
   */
  const completeLogin = useCallback(
    async (res: LoginCompleteResponse) => {
      const brand = brandThemeRef.current;
      beginEntry({ name: brand?.app_name ?? null, logo: brand?.logo ?? null });
      saveSession(res.token);
      // Sesión demo: guardar expiración (1h) para avisos/cuenta regresiva.
      if (res.demo_expires_at) {
        window.localStorage.setItem("frig.demo_expires_at", res.demo_expires_at);
      } else {
        window.localStorage.removeItem("frig.demo_expires_at");
      }
      // Activa la sucursal por defecto (o la única) y entra directo: el cambio
      // de sucursal dentro de la app lo hace el switcher del sidebar.
      const target = pickDefaultBranchId(res.user, res.branches);
      // Sucursal guardada de otra sesión/demo → fuera antes de cualquier request
      // (el X-Branch-ID se lee de localStorage en cada apiFetch).
      reconcileStoredBranch(res.user, res.branches, target);

      // Super admin: black puro, sin tema de ninguna sucursal/org.
      const skipTheme = res.user.is_superuser || res.user.type_user === "ADM";
      let home = "/dashboard";
      let applied = false;
      if (target) {
        try {
          const [config, branchTheme] = await Promise.all([
            fetchFrontendConfig(Number(target)),
            skipTheme
              ? Promise.resolve(null)
              : fetchBranchTheme(target).catch(() => null), // tema no crítico
          ]);
          // Organizaciones que el usuario posee: alimentan el guard de /organization.
          setOwnedOrganizations(res.owned_organizations ?? null);
          setFrontendConfig(config, target);
          if (branchTheme) {
            setTheme(branchTheme);
            applyThemeConfig(branchTheme);
          }
          home = getHomeRouteForUser(config.user, config.dashboard);
          applied = true;
        } catch {
          // Falló frontend-config: el layout reactivará la sucursal por defecto.
        }
      }
      if (!applied) {
        setOwnedOrganizations(res.owned_organizations ?? null);
        setSession(res.user, res.branches, res.permissions ?? null);
      }

      const firstAccess = isFirstAccess({
        userId: res.user.id,
        firstLoginFromApi: res.first_login,
        mustSetPassword: res.must_set_password,
      });
      markWelcomeSeen(res.user.id);
      arriveEntry({ greetingName: greetingNameFor(res.user), firstAccess });
      router.replace(home);

      // Red de seguridad tardía a propósito: si la navegación SPA no salió
      // (chunk caído, etc.), recarga dura al destino.
      window.setTimeout(() => {
        if (window.location.pathname.includes("/login")) {
          window.location.href =
            window.location.origin + (process.env.NEXT_PUBLIC_BASE_PATH || "") + home;
        }
      }, 8000);
    },
    [
      router,
      setFrontendConfig,
      setSession,
      setOwnedOrganizations,
      setTheme,
      beginEntry,
      arriveEntry,
    ],
  );

  // Canje del magic-link de contratación: /login/<slug>?token=… llega aquí
  // como ?branch=<slug>&token=<token>. Si el canje falla (expirado/inválido)
  // se muestra el error y queda disponible el login normal con clave.
  const [magicToken] = useState<string | null>(() =>
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("token"),
  );

  useEffect(() => {
    if (!magicToken) return;
    // Remonte durante el ingreso (cambia la clave del provider de queries):
    // el canje ya se hizo, no repetirlo con un token ya usado.
    if (useEntryTransition.getState().phase !== "idle") return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await fetchMagicLogin(magicToken);
        if (cancelled) return;
        if (res.must_set_password) {
          setMagicLoginResult(res);
          setMode("set_password");
        } else {
          await completeLogin(res);
        }
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Enlace inválido o expirado.",
        );
        setErrorKey((k) => k + 1);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [magicToken, completeLogin]);

  async function handleForgotSubmit(e: FormEvent) {
    e.preventDefault();
    setForgotError(null);
    setForgotLoading(true);
    try {
      // Respuesta genérica del backend (anti-enumeración): el mensaje es el
      // mismo exista o no el email.
      await forgotPassword(
        forgotPasswordBody(
          forgotEmail,
          loginSlug,
          Object.keys(SPONSORED_SLUGS),
          brandTheme?.branch_id,
        ),
      );
      setForgotSent(true);
    } catch (err) {
      setForgotError(
        err instanceof Error ? err.message : "No se pudo enviar la solicitud.",
      );
    } finally {
      setForgotLoading(false);
    }
  }

  function backToLogin() {
    setMode("login");
    setForgotSent(false);
    setForgotError(null);
    setForgotEmail("");
    setError(null);
  }

  async function handleSetPasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setSetPasswordError(null);
    if (newPassword.length < 8) {
      setSetPasswordError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setSetPasswordError("Las contraseñas no coinciden.");
      return;
    }
    setSetPasswordLoading(true);
    try {
      await setInitialPassword({ new_password: newPassword, confirm_password: confirmPassword });
      if (magicLoginResult) {
        await completeLogin(magicLoginResult);
      }
    } catch (err) {
      finishEntry();
      setSetPasswordError(
        err instanceof Error ? err.message : "No se pudo definir la contraseña.",
      );
    } finally {
      setSetPasswordLoading(false);
    }
  }

  // Identidad Frig SOLO sin tenant: con branding de sucursal la paleta la
  // deriva applyThemeConfig desde su primary (lo que eligió es lo que ve).
  const isFrigIdentity = !brandTheme;
  const darkSection = isFrigIdentity || brandTheme?.algorithm === "dark";

  return (
    <div
      className={cn("relative flex min-h-dvh flex-1 flex-col", isFrigIdentity ? "bg-[#0a0a0a]" : "bg-background text-foreground")}
      style={isFrigIdentity ? FRIG_IDENTITY_STYLE : undefined}
    >
      {/* Fondo único de identidad: horizonte cálido + red que reacciona al mouse */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-x-0 bottom-0 h-1/2"
          style={{
            background:
              "radial-gradient(120% 90% at 50% 115%, rgba(240,162,106,0.16), transparent 70%)",
          }}
        />
        <div
          className="absolute inset-0 opacity-70"
          style={{
            maskImage:
              "radial-gradient(140% 140% at 50% 50%, black 55%, transparent 100%)",
            WebkitMaskImage:
              "radial-gradient(140% 140% at 50% 50%, black 55%, transparent 100%)",
          }}
        >
          <HeroPlexus className="h-full w-full" />
        </div>
      </div>
      <section
        style={isFrigIdentity ? { "--input": "#27272a", "--border": "#27272a", "--muted": "#1c1c1f", "--muted-foreground": "#a1a1aa", "--accent": "#1c1c1f", "--background": "#0a0a0a", "--card": "#141414" } as React.CSSProperties : undefined}
        className={cn(
          "relative flex min-h-dvh flex-1 flex-col items-center justify-center px-4 py-10",
          darkSection ? "dark text-white" : "text-foreground",
        )}
      >
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="relative flex w-full max-w-sm flex-col overflow-hidden px-1 font-sans lg:min-h-[600px] lg:justify-center"
        >
          {/* Fade marcado entre modos: el contenido se desvanece con blur
              mientras la ola de nodos cubre el fondo y trae el siguiente. */}
          <AnimatePresence mode="wait">
          <motion.div
            key={`${mode}-${forgotSent}`}
            initial={{ opacity: 0, y: 14, filter: "blur(8px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -10, filter: "blur(8px)", transition: { duration: 0.25, ease: "easeIn" } }}
            // El contenido ESPERA a que la ola de nodos cubra todo (0.45s)
            // y recién emerge: primero el fondo, después el formulario.
            transition={{ duration: 0.65, delay: 0.45, ease: [0.22, 0.61, 0.36, 1] }}
            className="flex w-full flex-col"
            style={{ textShadow: "0 2px 18px rgba(0,0,0,0.75)" }}
          >
          {/* El wordmark de la marca presidiendo el formulario */}
          {/* Marca que preside el formulario: la del tenant si hay branding
              por host/slug; si no, el wordmark animado de Frig. */}
          {brandTheme ? (
            <div className="mb-8 flex flex-col items-center gap-3 text-center">
              <BrandLogo
                src={brandTheme.logo}
                alt={brandTheme.app_name ?? "Logo"}
                name={brandTheme.app_name}
                containerClassName="h-14 w-14 rounded-xl"
                className="h-14 w-14 rounded-xl object-contain"
              />
              <div>
                <h1 className="font-display text-2xl font-semibold tracking-tight">
                  {brandTheme.login_welcome_message ?? brandTheme.app_name ?? "Bienvenido"}
                </h1>
                {brandTheme.tagline && (
                  <p className="mt-1 text-sm text-muted-foreground">{brandTheme.tagline}</p>
                )}
              </div>
            </div>
          ) : (
            <FrigWordmarkMatrix className="mb-8 h-12 w-auto self-center" />
          )}
          {demoCase && mode === "login" && (
            <div
              className="mb-6 rounded-lg border-2 bg-card/60 p-3"
              style={{ borderColor: demoCase.brandColor }}
            >
              <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <KeyRound className="h-3.5 w-3.5" style={{ color: demoCase.brandColor }} />
                Acceso demo — {demoCase.name}
              </p>
              {demoCredentials ? (
                <>
                  <div className="mt-2 flex flex-col gap-1.5">
                    {(
                      [
                        {
                          kind: "user" as const,
                          label: "Usuario",
                          value: demoCredentials.demoUser,
                        },
                        {
                          kind: "password" as const,
                          label: "Clave",
                          value: demoCredentials.demoPassword,
                        },
                      ]
                    ).map((item) => (
                      <button
                        key={item.kind}
                        type="button"
                        onClick={() => copyCredential(item.kind, item.value)}
                        title="Clic para copiar"
                        className="flex cursor-pointer items-center justify-between gap-2 rounded border border-border bg-background/80 px-2 py-1.5 text-left font-sans text-xs transition-colors hover:border-foreground/40"
                      >
                        <span className="truncate">
                          <span className="text-muted-foreground">{item.label}: </span>
                          <span className="font-medium">{item.value}</span>
                        </span>
                        {copied === item.kind ? (
                          <span className="shrink-0 text-[10px] text-[#c67d52]">¡Copiado!</span>
                        ) : (
                          <Copy className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        )}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={useDemoCredentials}
                    className="mt-2 w-full cursor-pointer rounded border border-dashed px-2 py-1.5 text-xs font-medium transition-colors hover:bg-foreground/5"
                    style={{ borderColor: demoCase.brandColor, color: demoCase.brandColor }}
                  >
                    Usar estas credenciales
                  </button>
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    La sesión demo dura 1 hora. Juega, prueba y revienta el sistema.
                  </p>
                </>
              ) : (
                <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                  <Clock className="mt-0.5 h-3 w-3 shrink-0" />
                  {demoCredentialsReady
                    ? "Ingresa con las credenciales que te entregaron. La sesión demo dura 1 hora."
                    : "Cargando credenciales de la demo… La sesión dura 1 hora."}
                </p>
              )}
            </div>
          )}

          {mode === "set_password" ? (
            <form onSubmit={handleSetPasswordSubmit} className="flex flex-col gap-4">
              <div className="rounded-lg bg-primary/10 px-3 py-3 text-sm text-primary">
                <p className="font-medium">Define tu contraseña</p>
                <p className="mt-1 opacity-90">
                  Es tu primer ingreso. Crea una contraseña para acceder a tu cuenta.
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="new_password" className="text-sm font-medium">
                  Nueva contraseña
                </label>
                <Input
                  id="new_password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                />
                <p className="text-xs text-muted-foreground">
                  Mínimo 8 caracteres.
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="confirm_password" className="text-sm font-medium">
                  Confirmar contraseña
                </label>
                <Input
                  id="confirm_password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
              {setPasswordError && (
                <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
                  {setPasswordError}
                </p>
              )}
              <Button type="submit" size="lg" disabled={setPasswordLoading} className="bg-primary text-primary-foreground hover:bg-primary/90 mt-2 rounded-lg text-white">
                {setPasswordLoading ? "Guardando…" : "Definir contraseña"}
              </Button>
            </form>
          ) : mode === "forgot" ? (
            forgotSent ? (
              <div className="flex flex-col gap-4">
                <div className="rounded-lg bg-white/[0.04] px-3 py-3 text-sm text-zinc-200">
                  <p className="font-medium">Revisa tu correo</p>
                  <p className="mt-1 opacity-90">
                    Si el email existe en nuestro sistema, recibirás un enlace
                    para recuperar tu contraseña (válido por 24 horas). Si tu
                    sucursal tiene un portal propio, el correo te lleva al
                    enlace correcto.
                  </p>
                  {loginSlug ? (
                    <p className="mt-2 opacity-90">
                      Portal de esta sucursal: {`/login/${loginSlug}`}
                    </p>
                  ) : null}
                </div>
                <Button type="button" size="lg" className="bg-primary text-primary-foreground hover:bg-primary/90 mt-2 rounded-lg text-white" onClick={backToLogin}>
                  Volver al inicio de sesión
                </Button>
              </div>
            ) : (
              <form onSubmit={handleForgotSubmit} className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <label htmlFor="forgot-email" className="text-sm font-medium">
                    Correo
                  </label>
                  <Input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="tu@negocio.cl"
                  />
                  <p className="text-xs text-muted-foreground">
                    Ingresa el correo con el que ingresas a FRIG.
                  </p>
                </div>

                {forgotError && (
                  <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
                    {forgotError}
                  </p>
                )}

                <Button type="submit" size="lg" disabled={forgotLoading} className="bg-primary text-primary-foreground hover:bg-primary/90 mt-2 rounded-lg text-white">
                  {forgotLoading ? "Enviando…" : "Enviar correo de recuperación"}
                </Button>

                <div className="mt-3 text-center">
                  <button
                    type="button"
                    onClick={backToLogin}
                    className="cursor-pointer text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                  >
                    Volver al inicio de sesión
                  </button>
                </div>
              </form>
            )
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <label htmlFor="email" className="text-sm font-medium">
                  Correo
                </label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@negocio.cl"
                />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="password" className="text-sm font-medium">
                  Contraseña
                </label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>

              {error && (
                <p
                  key={errorKey}
                  className="login-shake rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger"
                >
                  {error}
                </p>
              )}

              <Button
                type="submit"
                size="lg"
                disabled={loading}
                onClick={firePulse}
                className="bg-primary text-primary-foreground hover:bg-primary/90 mt-2 rounded-lg text-white active:scale-[0.97] transition-transform"
              >
                {loading ? (
                  <span className="inline-flex items-center gap-2" role="status" aria-live="polite">
                    <Loader2 aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                    Verificando tus datos…
                  </span>
                ) : (
                  "Ingresar"
                )}
              </Button>

              <div className="mt-3 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setMode("forgot");
                    setError(null);
                  }}
                  className="cursor-pointer text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                >
                  ¿Olvidaste tu contraseña? Recupérala aquí
                </button>
              </div>
            </form>
          )}

          <SponsorBadge slug={loginSlug} className="mt-6" />

          {/* Atribución: el login del tenant reconoce la tecnología detrás. */}
          {brandTheme ? (
            <div className="mt-8 flex flex-col items-center gap-1.5 text-xs text-muted-foreground">
              <p>
                powered by{" "}
                <a
                  href={FRIG_REPO_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium underline-offset-4 transition-colors hover:text-foreground hover:underline"
                >
                  FRIG
                </a>
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/brand/frig-symbol.png`}
                alt=""
                aria-hidden
                className="h-4 w-auto opacity-60"
              />
            </div>
          ) : (
            <p className={cn("mt-8 text-center text-xs text-muted-foreground")}>
              Gestión comercial y gastronómica por FRIG
            </p>
          )}
          </motion.div>
          </AnimatePresence>
        </motion.div>

      </section>

      {/* Pulso de energía al ingresar */}
      <AnimatePresence>
        {pulse && (
          <motion.div
            className="pointer-events-none fixed inset-0 z-50"
            initial={{ opacity: 0.9 }}
            animate={{ opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.7, ease: "easeOut" }}
            style={{
              background:
                "radial-gradient(120% 120% at 50% 100%, rgba(240,162,106,0.4), transparent 60%)",
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
