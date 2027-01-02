import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
} from "@medusajs/framework/workflows-sdk";
import { uploadFilesWorkflow } from "@medusajs/medusa/core-flows";
import { INFORMATION_MODULE } from "~/modules/information";
import type { InformationModuleService } from "~/modules/information";

const EXTENSIONS = new Map([
  ["image/gif", "gif"],
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export interface OdooPicture {
  readonly checksum: string;
  readonly mimeType: string;
  /** Base64, as Medusa wants a file. */
  readonly content: string;
}

const rememberImageStep = createStep(
  "remember-odoo-image",
  async (image: { readonly id: string; readonly url: string }, { container }) => {
    const information = container.resolve<InformationModuleService>(INFORMATION_MODULE);
    await information.createOdooImages([image]);

    return new StepResponse(undefined, image.id);
  },
  async (id, { container }) => {
    if (id !== undefined) {
      await container.resolve<InformationModuleService>(INFORMATION_MODULE).deleteOdooImages([id]);
    }
  },
);

/** Keeps a file of an image in Odoo, where a Shopper can load it. */
export const keepOdooImageWorkflow = createWorkflow(
  "keep-odoo-image",
  (picture: WorkflowData<OdooPicture>) => {
    const input = transform({ picture }, ({ picture: { checksum, content, mimeType } }) => ({
      files: [
        {
          filename: `${checksum}.${EXTENSIONS.get(mimeType) ?? "bin"}`,
          mimeType,
          content,
          access: "public" as const,
        },
      ],
    }));
    const files = uploadFilesWorkflow.runAsStep({ input });
    rememberImageStep(
      transform({ files, picture }, ({ files: uploaded, picture: { checksum } }) => ({
        id: checksum,
        url: uploaded[0]?.url ?? "",
      })),
    );
  },
);
