import {
  createCaseV1,
  type CreateCaseV1Options,
} from "../../api/v1/client";
import type {
  CaseDetailV1,
  CreateCaseV1Request,
  CustomerType,
  StaffRole,
} from "../../api/v1/types";

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isUuidV4(value: string): boolean {
  return UUID_V4_RE.test(value);
}

export function generateClientIdV4(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID().toLowerCase();
  }
  const bytes = new Uint8Array(16);
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface CreateDraftCaseInput {
  clientId?: string;
  date: string;
  customerType?: CustomerType;
  address?: string;
  tower?: string;
  floor?: string;
  flat?: string;
  customer?: string;
  contact?: string;
  occupant?: string;
  phone?: string;
  projectId?: string | null;
  projectCode?: string;
}

export function buildCreateCaseV1Payload(
  input: CreateDraftCaseInput,
  role: StaffRole = "worker",
): CreateCaseV1Request {
  const clientId =
    input.clientId && isUuidV4(input.clientId.toLowerCase())
      ? input.clientId.toLowerCase()
      : generateClientIdV4();

  const payload: CreateCaseV1Request = {
    clientId,
    date: input.date,
    customerType: input.customerType ?? "property",
    address: input.address ?? "",
    tower: input.tower ?? "",
    floor: input.floor ?? "",
    flat: input.flat ?? "",
    customer: input.customer ?? "",
    contact: input.contact ?? "",
    occupant: input.occupant ?? "",
    phone: input.phone ?? "",
  };

  if (role === "worker") {
    payload.projectId = null;
    payload.projectCode = "";
  } else {
    payload.projectId = input.projectId ?? null;
    payload.projectCode = input.projectCode ?? "";
  }

  return payload;
}

export function createDraftCaseV1(
  input: CreateDraftCaseInput,
  role: StaffRole = "worker",
  options: CreateCaseV1Options = {},
): Promise<CaseDetailV1> {
  const payload = buildCreateCaseV1Payload(input, role);
  return createCaseV1(payload, options);
}
