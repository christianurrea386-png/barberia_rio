# Barbería Blessed

Sitio de reservas para Barbería Blessed. La app usa Supabase para autenticación, agenda compartida, perfiles, publicaciones y el panel del jefe.

## Conectar Supabase y Vercel

1. Crea un proyecto en [Supabase](https://supabase.com/) y espera a que termine de inicializarse.
2. En Supabase, abre **SQL Editor**, pega el contenido de `supabase-schema.sql` y ejecútalo. Esto crea las tablas, las políticas de acceso y el almacenamiento de fotos/videos; los perfiles reales se agregan desde el panel del jefe. Si ya ejecutaste una versión anterior, puedes ejecutar el archivo actualizado otra vez: quita únicamente los perfiles de demostración intactos y sin cuenta ni actividad; conserva los perfiles editados, vinculados o con historial.
3. En Vercel, abre el proyecto y ve a **Settings → Environment Variables**. Agrega estas variables para **Production** y **Preview**:
   - `SUPABASE_URL`: el **Project URL** de Supabase.
   - `SUPABASE_ANON_KEY`: la **publishable key** (o la clave `anon` heredada).

   Vercel las entrega a la ruta `/api/config`; solo se expone en el navegador la clave pública. No configures `service_role` ni secretos privados. Guarda los cambios y vuelve a desplegar el proyecto.
4. En Supabase **Authentication → URL Configuration**, configura como **Site URL** el dominio de Vercel y agrega ese dominio a **Redirect URLs**.
5. Publica los cambios de código en la rama conectada a Vercel para que se desplieguen.
6. Crea una cuenta desde la web con el correo que será del jefe y confirma el correo si Supabase lo solicita.
7. En Supabase **SQL Editor**, reemplaza el correo de este comando por el del jefe y ejecútalo:

   ```sql
   update public.profiles
   set role = 'owner'
   where email = 'jefe@tubarberia.cl';
   ```

   Cierra e inicia sesión para que aparezca el panel del jefe. Las cuentas nuevas siempre se crean como clientes; desde ese panel se asignan perfiles de barbero y se retira al equipo.

### Activar "Continuar con Google"

1. En Supabase, ve a **Authentication → Sign In / Providers → Google** y habilita Google.
2. En Google Cloud Console, crea un cliente OAuth de tipo **Web application**. En **Authorized redirect URIs**, agrega la URL de callback que muestra Supabase para el proyecto, con este formato: `https://<project-ref>.supabase.co/auth/v1/callback`.
3. Copia el **Client ID** y **Client Secret** de Google en la configuración del proveedor Google en Supabase y guarda.
4. En Supabase **Authentication → URL Configuration → Redirect URLs**, agrega el dominio de Vercel (por ejemplo, `https://tu-sitio.vercel.app/`). Agrega también la URL local si vas a probar en desarrollo.

El botón usa el dominio actual como destino al volver de Google. Las cuentas creadas así empiezan como clientes; no pongas el Client Secret de Google en Vercel ni en el código del navegador.

## Funciones y permisos

- **Jefe:** agrega perfiles nuevos escribiendo un nombre y especialidad, los edita, asigna cuentas y consulta ingresos de trabajos completados y reservas por cobrar.
- **Barbero:** confirma reservas, cambia horas, marca trabajos realizados, actualiza su horario semanal, cierra la jornada del día, publica varias fotos/videos por vez y configura los enlaces de Instagram, TikTok y Facebook que aparecen en su perfil.
- **Cliente:** crea una cuenta, reserva una hora y consulta o cancela sus reservas.
- El jefe puede retirar un barbero para conservar su historial o eliminarlo permanentemente cuando está inactivo. La eliminación permanente borra sus reservas, opiniones, publicaciones y los ingresos asociados.
- El jefe puede cambiar el nombre y la especialidad de cada perfil de barbero.
- Las publicaciones de barberos aceptan JPG, PNG, WebP, GIF, MP4, WebM y MOV, hasta 50 MB por archivo.
- El balance muestra ingresos brutos de servicios marcados como realizados; no procesa pagos ni descuenta gastos.

La base de datos aplica Row Level Security para que los permisos no dependan solo de la interfaz. Las fotos y videos se sirven públicamente para mostrarlos en los perfiles.

Si tu proyecto Supabase ya tenía el esquema aplicado, ejecuta una vez este permiso para habilitar la edición de perfiles (RLS sigue limitándolo al jefe):

```sql
grant update on public.barbers to authenticated;
```
