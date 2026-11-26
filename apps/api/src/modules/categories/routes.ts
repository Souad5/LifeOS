import { Router } from "express";
import { createCategorySchema, updateCategorySchema } from "@lifeos/shared";
import { createOnce, isUniqueViolation } from "../../lib/create";
import { asyncHandler, ok, parseWith } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import { DUPLICATE, deleteCategory, listCategories, toCategoryDto, updateCategory } from "./service";

export function categoryRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth);

  router.get(
    "/",
    asyncHandler(async (req, res) =>
      ok(res, { items: await listCategories(ctx.db, req.auth!.userId), nextCursor: null }),
    ),
  );

  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const input = parseWith(createCategorySchema, req.body);
      const userId = req.auth!.userId;
      try {
        const r = await createOnce(ctx.db, req, "category.create", input, async (tx) =>
          toCategoryDto(await tx.category.create({ data: { userId, name: input.name } })),
        );
        ok(res, r.body, r.status);
      } catch (e) {
        throw isUniqueViolation(e) ? DUPLICATE() : e;
      }
    }),
  );

  router.patch(
    "/:id",
    asyncHandler(async (req, res) => {
      const input = parseWith(updateCategorySchema, req.body);
      ok(res, await updateCategory(ctx.db, req.auth!.userId, String(req.params.id), input.name));
    }),
  );

  router.delete(
    "/:id",
    asyncHandler(async (req, res) => {
      await deleteCategory(ctx.db, req.auth!.userId, String(req.params.id));
      ok(res, { id: String(req.params.id) });
    }),
  );

  return router;
}
