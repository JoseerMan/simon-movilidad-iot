import { redirect } from 'next/navigation';

/**
 * Ruta raíz — redirige al login.
 * La lógica de redirección post-login está en el dashboard layout.
 */
export default function RootPage() {
  redirect('/login');
}
