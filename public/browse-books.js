document.addEventListener('DOMContentLoaded', () => {
    loadBooks();
    loadCategories();

    document.getElementById('searchInput')
        .addEventListener('input', displayFilteredBooks);

    document.getElementById('categoryFilter')
        .addEventListener('change', displayFilteredBooks);

    document.getElementById('resetFilters')
        .addEventListener('click', resetFilters);

    document.getElementById('logoutBtn')
        .addEventListener('click', logoutMember);
});

let allBooks = [];


// Load books from the existing API
async function loadBooks() {
    const grid = document.getElementById('bookGrid');

    try {
        const response = await fetch('/api/books');

        if (!response.ok) {
            throw new Error('Unable to retrieve books.');
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
            throw new Error('Unexpected catalogue response.');
        }

        allBooks = data;

        document.getElementById('totalBooks').textContent =
            allBooks.length;

        const totalAvailable = allBooks.reduce(
            (total, book) => total + Number(book.Available_Copies || 0),
            0
        );

        document.getElementById('availableCopies').textContent =
            totalAvailable;

        displayFilteredBooks();

    } catch (error) {
        console.error('Book catalogue error:', error);

        grid.replaceChildren();

        showState(
            grid,
            'Unable to load books',
            'Please check your connection and try again.'
        );

        document.getElementById('resultsCount').textContent =
            'Catalogue unavailable';
    }
}


// Load category options
async function loadCategories() {
    const select = document.getElementById('categoryFilter');

    try {
        const response = await fetch('/api/categories');

        if (!response.ok) {
            throw new Error('Unable to load categories.');
        }

        const categories = await response.json();

        categories.forEach(category => {
            const option = document.createElement('option');

            option.value = String(category.Category_ID);
            option.textContent = category.Category_Name;

            select.appendChild(option);
        });

    } catch (error) {
        console.error('Category loading error:', error);
    }
}


// Search and filter books
function displayFilteredBooks() {
    const searchTerm = document.getElementById('searchInput')
        .value.trim().toLowerCase();

    const categorySelect = document.getElementById('categoryFilter');

    const selectedCategory = categorySelect.value
        ? categorySelect.options[categorySelect.selectedIndex]
            .textContent.trim().toLowerCase()
        : '';

    const filteredBooks = allBooks.filter(book => {
        const title = String(book.Title || '').toLowerCase();
        const author = String(book.Author || '').toLowerCase();
        const category = String(book.Category_Name || '')
            .trim().toLowerCase();

        // Search by book title or author
        const matchesSearch =
            title.includes(searchTerm) ||
            author.includes(searchTerm);

        // Filter by category name
        const matchesCategory =
            selectedCategory === '' ||
            category === selectedCategory;

        return matchesSearch && matchesCategory;
    });

    renderBooks(filteredBooks);
}


// Display the book cards
function renderBooks(books) {
    const grid = document.getElementById('bookGrid');

    grid.replaceChildren();

    document.getElementById('resultsCount').textContent =
        `${books.length} ${books.length === 1 ? 'book' : 'books'} found`;

    if (books.length === 0) {
        showState(
            grid,
            'No books found',
            'Try another search term or reset your filters.'
        );
        return;
    }

    books.forEach(book => {
        const card = document.createElement('article');
        card.className = 'book-card';

        const cover = document.createElement('div');
        cover.className = 'book-cover';

        const coverSymbol = document.createElement('div');
        coverSymbol.className = 'book-cover-symbol';
        coverSymbol.textContent = 'R';

        cover.appendChild(coverSymbol);

        const content = document.createElement('div');
        content.className = 'book-content';

        const category = document.createElement('span');
        category.className = 'book-category';
        category.textContent = book.Category_Name || 'General';

        const title = document.createElement('h3');
        title.className = 'book-title';
        title.textContent = book.Title;

        const author = document.createElement('p');
        author.className = 'book-author';
        author.textContent = `By ${book.Author || 'Unknown author'}`;

        const publisher = document.createElement('p');
        publisher.className = 'book-meta';
        publisher.textContent =
            `Publisher: ${book.Publisher || 'Not specified'}`;

        const year = document.createElement('p');
        year.className = 'book-meta';
        year.textContent =
            `Publication year: ${book.Publication_Year || 'Not specified'}`;

        const availability = document.createElement('div');
        availability.className = 'book-availability';

        const availableCount = Number(book.Available_Copies || 0);
        const totalCopies = Number(book.Total_Copies || 0);

        const availabilityText = document.createElement('span');
        availabilityText.textContent =
            `${availableCount} of ${totalCopies} available`;

        const badge = document.createElement('span');
        badge.className = 'availability-badge';

        if (availableCount > 0) {
            badge.classList.add('available');
            badge.textContent = 'Available';
        } else {
            badge.classList.add('unavailable');
            badge.textContent = 'Unavailable';
        }

        availability.append(availabilityText, badge);

                // Add book information to the card.
        content.append(
            category,
            title,
            author,
            publisher,
            year,
            availability
        );

        // Create the reservation button.
        const holdButton = document.createElement('button');

        holdButton.type = 'button';
        holdButton.className = 'book-action';

        if (availableCount > 0) {

            holdButton.textContent = 'Available to Borrow';
            holdButton.disabled = true;

        } else {

            holdButton.textContent = 'Place Hold';

            holdButton.addEventListener('click', () => {
                placeBookHold(book.Book_ID, holdButton);
            });

        }

        content.appendChild(holdButton);

        card.append(cover, content);

        grid.appendChild(card);

    });
}


// Display empty and error states
function showState(container, headingText, messageText) {
    const box = document.createElement('div');
    box.className = 'state-box';

    const heading = document.createElement('h3');
    heading.textContent = headingText;

    const paragraph = document.createElement('p');
    paragraph.textContent = messageText;

    box.append(heading, paragraph);
    container.appendChild(box);
}


// Reset search and category filters
function resetFilters() {
    document.getElementById('searchInput').value = '';
    document.getElementById('categoryFilter').value = '';

    displayFilteredBooks();
}


// Log out
async function logoutMember() {
    if (!window.confirm('Are you sure you want to log out?')) {
        return;
    }

    const button = document.getElementById('logoutBtn');

    button.disabled = true;
    button.textContent = 'Logging out...';

    try {
        const response = await fetch('/api/auth/logout', {
            method: 'POST'
        });

        const result = await response.json();

        if (response.ok && result.success) {
            window.location.href = '/auth.html';
            return;
        }

        alert(result.message || 'Unable to log out.');

    } catch (error) {
        console.error('Logout error:', error);
        alert('Unable to connect to the server.');
    }

    button.disabled = false;
    button.textContent = 'Logout';
}

// ============================================
// PLACE A BOOK HOLD
// ============================================

async function placeBookHold(bookId, button) {

    const confirmed = window.confirm(
        'No unreserved copy is currently available. Would you like to join the waiting queue for this book?'
    );

    if (!confirmed) {
        return;
    }

    const originalText = button.textContent;

    button.disabled = true;
    button.textContent = 'Placing Hold...';

    try {

        const response = await fetch('/api/member/holds', {
            method: 'POST',

            headers: {
                'Content-Type': 'application/json'
            },

            body: JSON.stringify({
                bookId: bookId
            })
        });

        const result = await response.json();

        if (response.status === 401 || response.status === 403) {
            if (response.status === 401) {
                window.location.href = '/auth.html';
                return;
            }

            alert(result.message || 'Your account cannot place reservations.');
            return;
        }

        if (!response.ok || !result.success) {
            alert(result.message || 'Unable to place the reservation.');
            return;
        }

        alert(result.message);

        // Refresh the catalogue after a successful hold.
        await loadBooks();

    } catch (error) {

        console.error('Place hold error:', error);

        alert('Unable to connect to the server. Please try again.');

    } finally {

        if (button.isConnected) {
            button.disabled = false;
            button.textContent = originalText;
        }

    }
}