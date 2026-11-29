import { WorkerEntrypoint } from "cloudflare:workers";
import type { Env } from "../env";
import { type DirectDownload, directDownloadRow } from "./direct";
import { countServedDownload } from "./repository";

// Reached only over a service binding, never from the public hostname.
export class DownloadLedger extends WorkerEntrypoint<Env> {
  async record(download: DirectDownload) {
    const row = directDownloadRow(download, new Date());
    if (row) await countServedDownload(this.env.DB, row);
  }
}
