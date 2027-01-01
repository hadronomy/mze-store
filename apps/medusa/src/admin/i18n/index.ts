/**
 * The words of the login page. Medusa reads `title` and `hint` as its own; the rest is for the button
 * of Pocket ID. Medusa keeps its own words for all other pages.
 */
export default {
  en: {
    translation: {
      login: {
        title: "Welcome to the shop",
        hint: "Sign in to the admin",
        pocketId: {
          continue: "Continue with Pocket ID",
          opens: "Opening Pocket ID",
          failed: "Pocket ID does not answer. Try again in a moment.",
          or: "or",
        },
      },
    },
  },
  es: {
    translation: {
      login: {
        title: "Te damos la bienvenida",
        hint: "Entra en la administración de la tienda",
        pocketId: {
          continue: "Continuar con Pocket ID",
          opens: "Abriendo Pocket ID",
          failed: "Pocket ID no responde. Inténtalo de nuevo en un momento.",
          or: "o",
        },
      },
    },
  },
};
