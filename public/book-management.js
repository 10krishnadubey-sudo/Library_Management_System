// ReadWell Book Management

const categorySelect = document.getElementById('category');
const bookForm = document.getElementById('bookForm');
const formMessage = document.getElementById('formMessage');
const catalogueMessage = document.getElementById('catalogueMessage');
const bookTableBody = document.getElementById('bookTableBody');
// Physical Copy Management elements
const copyForm = document.getElementById('copyForm');
const copyBookSelect = document.getElementById('copyBook');
const copyMessage = document.getElementById('copyMessage');
const copyTableBody = document.getElementById('copyTableBody');


// Load categories into the dropdown
async function loadCategories() {
    try {
        const response = await fetch('/api/categories');
        const categories = await response.json();

        if (!response.ok || !Array.isArray(categories)) {
            throw new Error('Unable to load categories.');
        }

        categorySelect.replaceChildren();

        const firstOption = document.createElement('option');
        firstOption.value = '';
        firstOption.textContent = 'Select a category';
        firstOption.disabled = true;
        firstOption.selected = true;

        categorySelect.appendChild(firstOption);

        categories.forEach(category => {
            const option = document.createElement('option');

            option.value = category.Category_ID;
            option.textContent = category.Category_Name;

            categorySelect.appendChild(option);
        });

        if (categories.length === 0) {
            categorySelect.replaceChildren();

            const option = document.createElement('option');
            option.value = '';
            option.textContent = 'No categories available';

            categorySelect.appendChild(option);
        }

    } catch (error) {
        categorySelect.replaceChildren();

        const option = document.createElement('option');
        option.value = '';
        option.textContent = 'Unable to load categories';

        categorySelect.appendChild(option);

        console.error('Category loading error:', error);
    }
}


// Load books into the catalogue table
async function loadBooks() {
    bookTableBody.replaceChildren();

    const loadingRow = document.createElement('tr');
    const loadingCell = document.createElement('td');

    loadingCell.colSpan = 5;
    loadingCell.textContent = 'Loading books...';

    loadingRow.appendChild(loadingCell);
    bookTableBody.appendChild(loadingRow);

    try {
        const response = await fetch('/api/books');
        const books = await response.json();

        if (!response.ok || !Array.isArray(books)) {
            throw new Error('Unable to load the catalogue.');
        }

        bookTableBody.replaceChildren();

        if (books.length === 0) {
            const row = document.createElement('tr');
            const cell = document.createElement('td');

            cell.colSpan = 5;
            cell.textContent = 'No books found in the catalogue.';

            row.appendChild(cell);
            bookTableBody.appendChild(row);

            return;
        }

        books.forEach(book => {
            const row = document.createElement('tr');

            const values = [
                book.Title,
                book.Author,
                book.Category_Name,
                book.Total_Copies,
                book.Available_Copies
            ];

            values.forEach(value => {
                const cell = document.createElement('td');
                cell.textContent = value ?? '—';
                row.appendChild(cell);
            });

            bookTableBody.appendChild(row);
        });

    } catch (error) {
        const row = document.createElement('tr');
        const cell = document.createElement('td');

        cell.colSpan = 5;
        cell.textContent = 'Unable to load books. Please refresh the catalogue.';

        row.appendChild(cell);
        bookTableBody.replaceChildren(row);

        console.error('Book loading error:', error);
    }
}


// Add a new book
bookForm.addEventListener('submit', async event => {
    event.preventDefault();

    formMessage.textContent = 'Saving book...';

    const submitButton = bookForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;

    const bookData = {
        title: document.getElementById('title').value.trim(),
        author: document.getElementById('author').value.trim(),
        publisher: document.getElementById('publisher').value.trim(),
        year: document.getElementById('year').value,
        category: categorySelect.value
    };

    try {
        const response = await fetch('/api/books', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(bookData)
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || 'Unable to add the book.');
        }

        formMessage.textContent = data.message;
        bookForm.reset();

        await loadBooks();
        await loadCategories();

    } catch (error) {
        formMessage.textContent = error.message;
    } finally {
        submitButton.disabled = false;
    }
});


// Refresh the catalogue when requested
document.getElementById('refreshBooks')
    .addEventListener('click', loadBooks);


    // Load books into the physical-copy dropdown
async function loadCopyBookOptions() {
    try {
        const response = await fetch('/api/books');
        const books = await response.json();

        if (!response.ok || !Array.isArray(books)) {
            throw new Error('Unable to load books.');
        }

        copyBookSelect.replaceChildren();

        const firstOption = document.createElement('option');
        firstOption.value = '';
        firstOption.textContent = 'Select a book';
        firstOption.disabled = true;
        firstOption.selected = true;

        copyBookSelect.appendChild(firstOption);

        books.forEach(book => {
            const option = document.createElement('option');

            option.value = book.Book_ID;
            option.textContent = `${book.Title} — ${book.Author}`;

            copyBookSelect.appendChild(option);
        });

        if (books.length === 0) {
            firstOption.textContent = 'No books available';
        }

    } catch (error) {
        copyBookSelect.replaceChildren();

        const option = document.createElement('option');
        option.value = '';
        option.textContent = 'Unable to load books';

        copyBookSelect.appendChild(option);

        console.error('Copy book options error:', error);
    }
}


// Load existing physical copies
async function loadCopies() {
    copyTableBody.replaceChildren();

    const loadingRow = document.createElement('tr');
    const loadingCell = document.createElement('td');

    loadingCell.colSpan = 4;
    loadingCell.textContent = 'Loading physical copies...';

    loadingRow.appendChild(loadingCell);
    copyTableBody.appendChild(loadingRow);

    try {
        const response = await fetch('/api/copies');
        const copies = await response.json();

        if (!response.ok || !Array.isArray(copies)) {
            throw new Error('Unable to load physical copies.');
        }

        copyTableBody.replaceChildren();

        if (copies.length === 0) {
            const row = document.createElement('tr');
            const cell = document.createElement('td');

            cell.colSpan = 4;
            cell.textContent = 'No physical copies found.';

            row.appendChild(cell);
            copyTableBody.appendChild(row);

            return;
        }

        copies.forEach(copy => {
            const row = document.createElement('tr');

            const values = [
                copy.Accession_Number,
                copy.Title,
                copy.Copy_Status,
                `₹${Number(copy.Replacement_Cost).toFixed(2)}`
            ];

            values.forEach(value => {
                const cell = document.createElement('td');
                cell.textContent = value ?? '—';
                row.appendChild(cell);
            });

            copyTableBody.appendChild(row);
        });

    } catch (error) {
        copyTableBody.replaceChildren();

        const row = document.createElement('tr');
        const cell = document.createElement('td');

        cell.colSpan = 4;
        cell.textContent = 'Unable to load physical copies. Please refresh.';

        row.appendChild(cell);
        copyTableBody.appendChild(row);

        console.error('Physical copies loading error:', error);
    }
}


// Add a physical copy
copyForm.addEventListener('submit', async event => {
    event.preventDefault();

    copyMessage.textContent = 'Adding physical copy...';

    const submitButton = copyForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;

    const copyData = {
        bookId: copyBookSelect.value,
        accessionNumber: document.getElementById('accessionNumber').value.trim(),
        replacementCost: document.getElementById('replacementCost').value
    };

    try {
        const response = await fetch('/api/copies', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(copyData)
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || 'Unable to add physical copy.');
        }

        copyMessage.textContent = data.message;

        copyForm.reset();

        await loadCopies();
        await loadBooks();
        await loadCopyBookOptions();

    } catch (error) {
        copyMessage.textContent = error.message;
    } finally {
        submitButton.disabled = false;
    }
});


// Initial physical-copy loading
loadCopyBookOptions();
loadCopies();


// Refresh physical copies
const refreshCopiesButton = document.getElementById('refreshCopies');

if (refreshCopiesButton) {
    refreshCopiesButton.addEventListener('click', loadCopies);
}
// Initial page loading
loadCategories();
loadBooks();