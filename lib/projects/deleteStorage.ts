import { deleteRemotionObject } from "@/lib/aws/remotion";
import { deleteUploadsUnderPrefix } from "@/lib/aws/s3";

export async function deleteProjectStorage(input: {
  prefix: string;
  renderOutputs: readonly { bucket: string; key: string }[];
}): Promise<void> {
  for (const output of input.renderOutputs) {
    if (output.key.length === 0) {
      continue;
    }
    try {
      await deleteRemotionObject(output);
    } catch {
      // A missing export permission should not keep the project in the library.
    }
  }
  try {
    await deleteUploadsUnderPrefix(input.prefix);
  } catch {
    // Objects expire on the bucket lifecycle if this account cannot delete them.
  }
}
