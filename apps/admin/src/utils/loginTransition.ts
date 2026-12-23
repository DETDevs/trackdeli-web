/**
 * 406a · Bandera en memoria (sin persistir) para que PublicRoute permita
 * completar la subida de la cortina al iniciar sesión desde /login,
 * sin retrasar a quienes ya tienen sesión al entrar a /login.
 */
let loginTransitionActive = false;

export function beginLoginTransition(): void {
  loginTransitionActive = true;
}

export function endLoginTransition(): void {
  loginTransitionActive = false;
}

export function isLoginTransitionActive(): boolean {
  return loginTransitionActive;
}
