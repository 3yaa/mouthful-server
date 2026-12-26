import express from "express";
import {
	id,
	optional,
	text,
	validateQuery,
} from "../../middleware/validateQuery.js";
import {
	useHardcoverAPI,
	useHardcoverRefreshAPI,
	useHardcoverMultiAPI,
} from "../../controllers/books/hardcoverAPI.js";

const booksAPIRouter = express.Router();

const validateBooksAPI = validateQuery({ title: text(2), key: optional(id) });

booksAPIRouter.get("/hardcover", validateBooksAPI, useHardcoverAPI);
booksAPIRouter.get("/hardcover-multi", validateBooksAPI, useHardcoverMultiAPI);
booksAPIRouter.get(
	"/hardcover-refresh",
	validateQuery({ key: id }),
	useHardcoverRefreshAPI,
);

export { booksAPIRouter };
