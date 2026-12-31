// `mze dev` loads this into Medusa before anything else. The local Resend drops
// the attachments of an email, so its inbox would show a broken picture for each
// drawing. This writes the drawings into the HTML on their way there. A
// deployment never loads it.
const inbox = `${process.env.RESEND_BASE_URL}/emails`;
const { fetch } = globalThis;

const withPictures = ({ html, attachments = [], ...email }) => ({
  ...email,
  html: attachments.reduce(
    (page, { content_id: id, content_type: type, content }) =>
      page?.replaceAll(`"cid:${id}"`, `"data:${type};base64,${content}"`),
    html,
  ),
});

globalThis.fetch = (url, options) =>
  url === inbox && options?.method === "POST"
    ? fetch(url, { ...options, body: JSON.stringify(withPictures(JSON.parse(options.body))) })
    : fetch(url, options);
