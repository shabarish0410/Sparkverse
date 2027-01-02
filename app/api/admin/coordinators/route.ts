import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { deleteCoordinator, listCoordinators, upsertCoordinator } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const coordinators = await listCoordinators();
  return NextResponse.json(
    { coordinators },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await request.json()) as {
      id?: string;
      trackId?: string;
      name?: string;
      role?: string;
      association?: string;
      phone?: string;
      email?: string;
      photoUrl?: string;
      sortOrder?: number;
    };

    if (!body.name?.trim() || !body.role?.trim()) {
      return NextResponse.json(
        { error: "Coordinator name and role are required." },
        { status: 400 },
      );
    }

    const coordinator = await upsertCoordinator({
      id: body.id,
      trackId: body.trackId || "all",
      name: body.name,
      role: body.role,
      association: body.association || "Spark Innovation Centre",
      phone: body.phone || "",
      email: body.email || "",
      photoUrl: body.photoUrl || "",
      sortOrder: typeof body.sortOrder === "number" ? body.sortOrder : 0,
    });

    try {
      revalidatePath("/tracks/[trackId]", "page");
      revalidatePath("/admin");
    } catch {
      // ignore
    }

    return NextResponse.json(
      { coordinator, coordinators: await listCoordinators() },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Coordinator create/update error:", error);
    return NextResponse.json({ error: "Unable to save coordinator." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  return POST(request);
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get("id") || "";
    if (!id.trim()) {
      return NextResponse.json({ error: "Coordinator id is required." }, { status: 400 });
    }
    const deleted = await deleteCoordinator(id.trim());
    if (!deleted) {
      return NextResponse.json(
        { error: "Coordinator not found on this server instance. Reload the list and try again." },
        { status: 404 },
      );
    }
    try {
      revalidatePath("/tracks/[trackId]", "page");
      revalidatePath("/admin");
    } catch {
      // ignore
    }
    return NextResponse.json(
      { ok: true, coordinators: await listCoordinators() },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Coordinator delete error:", error);
    return NextResponse.json({ error: "Unable to delete coordinator." }, { status: 500 });
  }
}
