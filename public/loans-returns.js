// ReadWell - Loans and Returns

const memberSelect = document.getElementById('memberSelect');
const copySelect = document.getElementById('copySelect');
const issueBookForm = document.getElementById('issueBookForm');

const issueMessage = document.getElementById('issueMessage');
const activeLoansBody = document.getElementById('activeLoansBody');
const refreshLoansButton = document.getElementById('refreshLoans');


// Show messages
function showMessage(element, message, isError = false) {
    element.textContent = message;
    element.style.color = isError ? '#c0392b' : '#218838';
}


// Load approved members
async function loadMembers() {
    try {
        const response = await fetch('/api/librarian/active-members');
        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Unable to load members.');
        }

        memberSelect.innerHTML = '<option value="">Select a member</option>';

        data.members.forEach(member => {
            const option = document.createElement('option');

            option.value = member.Member_ID;
            option.textContent =
                `${member.Member_Name} (ID: ${member.Member_ID})`;

            memberSelect.appendChild(option);
        });

    } catch (error) {
        showMessage(issueMessage, error.message, true);
    }
}


// Load available physical copies
async function loadAvailableCopies() {
    try {
        const response = await fetch('/api/librarian/available-copies');
        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Unable to load available copies.');
        }

        copySelect.innerHTML = '<option value="">Select a book copy</option>';

        data.copies.forEach(copy => {
            const option = document.createElement('option');

            option.value = copy.Copy_ID;
            option.textContent =
                `${copy.Title} - Accession: ${copy.Accession_Number}`;

            copySelect.appendChild(option);
        });

    } catch (error) {
        showMessage(issueMessage, error.message, true);
    }
}


// Format dates returned by MySQL
function formatDate(dateValue) {
    if (!dateValue) {
        return '-';
    }

    const dateString = String(dateValue).slice(0, 10);
    const parts = dateString.split('-');

    if (parts.length !== 3) {
        return dateString;
    }

    const [year, month, day] = parts;

    return `${day} ${new Date(
        Number(year),
        Number(month) - 1,
        1
    ).toLocaleString('en-IN', { month: 'short' })} ${year}`;
}


// Load active loans
async function loadActiveLoans() {
    try {
        const response = await fetch('/api/librarian/active-loans');
        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Unable to load active loans.');
        }

        activeLoansBody.innerHTML = '';

        if (data.loans.length === 0) {
            activeLoansBody.innerHTML = `
                <tr>
                    <td colspan="8">No active loans found.</td>
                </tr>
            `;
            return;
        }

        data.loans.forEach(loan => {
            const row = document.createElement('tr');

        const values = [
       loan.Loan_ID,
       loan.Member_Name,
       loan.Title,
       loan.Accession_Number,
       formatDate(loan.Issue_Date),
       formatDate(loan.Due_Date),
       loan.Loan_Status
     ];

            values.forEach(value => {
                const cell = document.createElement('td');
                cell.textContent = value ?? '-';
                row.appendChild(cell);
            });

            const actionCell = document.createElement('td');

// Return Book button
const returnButton = document.createElement('button');

returnButton.type = 'button';
returnButton.textContent = 'Return Book';
returnButton.className = 'return-button';

returnButton.addEventListener('click', () => {
    returnBook(loan.Loan_ID, returnButton);
});

actionCell.appendChild(returnButton);

// Mark as Lost button
const lostButton = document.createElement('button');

lostButton.type = 'button';
lostButton.textContent = 'Mark as Lost';
lostButton.className = 'lost-button';

lostButton.style.marginLeft = '8px';

lostButton.addEventListener('click', () => {
    markBookAsLost(loan.Loan_ID, lostButton);
});

actionCell.appendChild(lostButton);

row.appendChild(actionCell);

            activeLoansBody.appendChild(row);
        });

    } catch (error) {
        activeLoansBody.innerHTML = `
            <tr>
                <td colspan="8">Unable to load active loans.</td>
            </tr>
        `;

        console.error('Active loans error:', error);
    }
}


// Issue a book
issueBookForm.addEventListener('submit', async function (event) {
    event.preventDefault();

    const memberId = memberSelect.value;
    const copyId = copySelect.value;

    if (!memberId || !copyId) {
        showMessage(
            issueMessage,
            'Please select both a member and a book copy.',
            true
        );
        return;
    }

    const submitButton = issueBookForm.querySelector(
        'button[type="submit"]'
    );

    submitButton.disabled = true;
    showMessage(issueMessage, 'Issuing book...');

    try {
        const response = await fetch('/api/loans/issue', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                memberId: Number(memberId),
                copyId: Number(copyId)
            })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Unable to issue the book.');
        }

        showMessage(issueMessage, data.message);

        issueBookForm.reset();

        await Promise.all([
            loadAvailableCopies(),
            loadActiveLoans()
        ]);

    } catch (error) {
        showMessage(issueMessage, error.message, true);
    } finally {
        submitButton.disabled = false;
    }
});


// Return a book
async function returnBook(loanId, button) {
    const confirmed = confirm(
        'Are you sure you want to return this book?'
    );

    if (!confirmed) {
        return;
    }

    button.disabled = true;

    try {
        const response = await fetch(`/api/loans/${loanId}/return`, {
            method: 'POST'
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Unable to return the book.');
        }

        showMessage(issueMessage, data.message);

        await Promise.all([
            loadAvailableCopies(),
            loadActiveLoans()
        ]);

    } catch (error) {
        showMessage(issueMessage, error.message, true);
        button.disabled = false;
    }
}


// Refresh active loans
if (refreshLoansButton) {
    refreshLoansButton.addEventListener('click', async function () {
        await Promise.all([
            loadMembers(),
            loadAvailableCopies(),
            loadActiveLoans()
        ]);
    });
}

// Mark a book as lost
async function markBookAsLost(loanId, button) {
    const confirmed = confirm(
        'Are you sure you want to mark this book as lost? A replacement charge will be created.'
    );

    if (!confirmed) {
        return;
    }

    button.disabled = true;

    try {
        const response = await fetch(`/api/loans/${loanId}/lost`, {
            method: 'POST'
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(
                data.message || 'Unable to mark the book as lost.'
            );
        }

        showMessage(issueMessage, data.message);

        await Promise.all([
            loadAvailableCopies(),
            loadActiveLoans()
        ]);

    } catch (error) {
        showMessage(issueMessage, error.message, true);
        button.disabled = false;
    }
}

// Load data when the page opens
loadMembers();
loadAvailableCopies();
loadActiveLoans();