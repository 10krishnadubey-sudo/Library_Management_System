const bookGrid = document.getElementById("bookGrid");
const bookSearch = document.getElementById("bookSearch");
const bookSort = document.getElementById("bookSort");
const bookCount = document.getElementById("bookCount");
const catalogueStatus = document.getElementById("catalogueStatus");
const emptyState = document.getElementById("emptyState");

let allBooks = [];


/* Load books from the backend */

async function loadBooks() {
    catalogueStatus.textContent = "Loading the collection...";

    try {
        const response = await fetch("/api/books");

        if (!response.ok) {
            throw new Error("Unable to load books.");
        }

        allBooks = await response.json();

        bookCount.textContent = allBooks.length;

        displayBooks();

    } catch (error) {
        console.error("Catalogue error:", error);

        catalogueStatus.textContent =
            "We couldn't load the catalogue. Please try refreshing the page.";

        bookGrid.replaceChildren();
        emptyState.hidden = true;
        bookCount.textContent = "—";
    }
}


/* Search and sort the books */

function displayBooks() {
    const searchText = bookSearch.value.trim().toLowerCase();

    let filteredBooks = allBooks.filter((book) => {
        const title = String(book.Title || "").toLowerCase();
        const author = String(book.Author || "").toLowerCase();
        const category = String(book.Category_Name || "").toLowerCase();

        return (
            title.includes(searchText) ||
            author.includes(searchText) ||
            category.includes(searchText)
        );
    });

    if (bookSort.value === "title") {
        filteredBooks.sort((a, b) =>
            String(a.Title || "").localeCompare(String(b.Title || ""))
        );
    }

    if (bookSort.value === "author") {
        filteredBooks.sort((a, b) =>
            String(a.Author || "").localeCompare(String(b.Author || ""))
        );
    }

    if (bookSort.value === "available") {
        filteredBooks.sort((a, b) =>
            Number(b.Available_Copies || 0) -
            Number(a.Available_Copies || 0)
        );
    }

    renderBooks(filteredBooks);
}


/* Display book cards */

function renderBooks(books) {
    bookGrid.replaceChildren();

    catalogueStatus.textContent =
        `${books.length} ${books.length === 1 ? "book" : "books"} found`;

    emptyState.hidden = books.length !== 0;

    books.forEach((book) => {
        const totalCopies = Number(book.Total_Copies || 0);
        const availableCopies = Number(book.Available_Copies || 0);

        const isAvailable = availableCopies > 0;

        const card = document.createElement("article");
        card.className = "book-card";

        const top = document.createElement("div");
        top.className = "book-card-top";

        const category = document.createElement("span");
        category.className = "book-category";
        category.textContent = book.Category_Name || "Uncategorised";

        const status = document.createElement("span");
        status.className = isAvailable
            ? "book-status"
            : "book-status unavailable";

        status.textContent = isAvailable ? "Available" : "Unavailable";

        top.append(category, status);

        const title = document.createElement("h3");
        title.textContent = book.Title || "Untitled";

        const author = document.createElement("p");
        author.className = "book-author";
        author.textContent = `By ${book.Author || "Unknown author"}`;

        const meta = document.createElement("div");
        meta.className = "book-meta";

        const year = document.createElement("span");
        year.textContent = book.Publication_Year
            ? `Published ${book.Publication_Year}`
            : "Publication year unavailable";

        const availability = document.createElement("span");
        availability.className = "book-availability";
        availability.textContent =
            `${availableCopies} / ${totalCopies} available`;

        meta.append(year, availability);

        card.append(top, title, author, meta);

        bookGrid.appendChild(card);
    });
}


/* Search as the user types */

bookSearch.addEventListener("input", displayBooks);


/* Change sorting order */

bookSort.addEventListener("change", displayBooks);


/* Mobile navigation */

const mobileMenuButton = document.getElementById("mobileMenuButton");
const mobileMenu = document.getElementById("mobileMenu");

mobileMenuButton.addEventListener("click", () => {
    const isOpen = mobileMenu.classList.toggle("open");

    mobileMenuButton.setAttribute("aria-expanded", String(isOpen));
});

mobileMenu.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
        mobileMenu.classList.remove("open");
        mobileMenuButton.setAttribute("aria-expanded", "false");
    });
});


/* Footer year */

document.getElementById("currentYear").textContent =
    new Date().getFullYear();


/* Start the application */

loadBooks();