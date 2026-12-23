import { redirect } from "next/navigation";
import { viewUrl } from "../../../../src/features/research-workbench/views";

export default function History() {
  redirect(viewUrl(12));
}
