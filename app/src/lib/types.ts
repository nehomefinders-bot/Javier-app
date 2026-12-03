export type UserRole = "admin" | "customer";

export type ProjectStatus =
  | "booked"
  | "shot"
  | "uploaded"
  | "invoiced"
  | "paid"
  | "delivered";

export const PROJECT_STATUSES: ProjectStatus[] = [
  "booked",
  "shot",
  "uploaded",
  "invoiced",
  "paid",
  "delivered",
];

export type DeliveryStatus =
  | "not_uploaded"
  | "uploaded"
  | "locked"
  | "released"
  | "downloaded";

export type InvoiceStatus = "draft" | "sent" | "partially_paid" | "paid" | "void";

export interface Profile {
  id: string;
  email: string;
  role: UserRole;
  customer_id: string | null;
}

export interface Customer {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  is_demo?: boolean;
  created_at: string;
}

export interface Project {
  id: string;
  customer_id: string;
  title: string;
  property_address: string | null;
  status: ProjectStatus;
  service_id: string | null;
  appointment_id: string | null;
  ready_for_upload: boolean;
  created_at: string;
}

export interface Gallery {
  id: string;
  project_id: string;
  customer_id: string;
  title: string;
  delivery_status: DeliveryStatus;
  access_granted: boolean;
  released_at: string | null;
}

export interface Photo {
  id: string;
  gallery_id: string;
  filename: string;
  original_path: string;
  preview_path: string | null;
  thumb_path: string | null;
  is_sample: boolean;
  status: "pending" | "uploaded" | "failed";
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  sort_order: number;
  uploaded_at: string | null;
  created_at: string;
}

export interface Invoice {
  id: string;
  number: string;
  project_id: string;
  customer_id: string;
  amount_cents: number;
  currency: string;
  status: InvoiceStatus;
  due_date: string | null;
  created_at: string;
}
