import {
	validateBookBody,
	validateMediaId,
} from "../../middleware/validateMedia.js";
import express from "express";
import {
	getRandomBooks,
	getBooks,
	getBook,
	patchBook,
	createBook,
	deleteBook,
} from "../../controllers/books/bookControllers.js";
import {
	validateBookPatch,
	validateBookCreate,
	validateBookRefresh,
} from "../../middleware/books/validateBooks.js";

const booksRouter = express.Router();
booksRouter.param("id", validateMediaId);

booksRouter.get("/random", getRandomBooks);
booksRouter.get("/", getBooks);
booksRouter.get("/:id", getBook);
booksRouter.post("/", validateBookBody, validateBookCreate, createBook);
booksRouter.patch("/:id", validateBookBody, validateBookPatch, patchBook);
booksRouter.patch(
	"/:id/refresh",
	validateBookBody,
	validateBookRefresh,
	patchBook,
);
booksRouter.delete("/:id", deleteBook);

export { booksRouter };
