import { getStaff } from "../../../../../../lib/access";
import { transaction } from "../../../../../../lib/db";
import { sameOrigin } from "../../../../../../lib/http";
import { configuredObjectStore } from "../../../../../../lib/object-storage";
import {
  ApiV1HttpError,
  forbiddenOriginV1Error,
  unauthorizedV1Error,
  v1ErrorResponse,
} from "../../../../../../lib/v1/http";
import { uploadCaseAssetV1 } from "../../../../../../lib/v1/offline-sync-service";
import {
  parseCaseAssetUploadFormV1,
  parseCaseIdV1,
  parseRequiredIdempotencyKey,
} from "../../../../../../lib/v1/schemas";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ caseId: string }> },
) {
  try {
    if (!sameOrigin(request)) {
      return v1ErrorResponse(forbiddenOriginV1Error());
    }

    const staff = await getStaff(request);
    if (!staff) return v1ErrorResponse(unauthorizedV1Error());

    const { caseId: rawCaseId } = await params;
    const caseId = parseCaseIdV1(rawCaseId);
    const idempotencyKey = parseRequiredIdempotencyKey(
      request.headers.get("x-idempotency-key"),
      caseId,
    );

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new ApiV1HttpError({
        status: 400,
        errorCode: "INVALID_REQUEST_BODY",
        message: "請求內容格式不正確。",
        caseId,
        invalidFields: [
          {
            fieldKey: "body",
            itemId: null,
            reason: "Expected multipart/form-data payload",
          },
        ],
      });
    }

    const input = await parseCaseAssetUploadFormV1(formData, caseId);
    const store = configuredObjectStore();

    const payload = await transaction((client) =>
      uploadCaseAssetV1(client, store, staff, caseId, input, idempotencyKey),
    );

    return Response.json(payload, {
      status: 200,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return v1ErrorResponse(error);
  }
}
