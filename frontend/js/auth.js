const loginTab = document.getElementById("loginTab");
const registerTab = document.getElementById("registerTab");

const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");

const authTitle = document.getElementById("authTitle");
const authDescription = document.getElementById("authDescription");
const authMessage = document.getElementById("authMessage");


/* Show a message to the user */

function showAuthMessage(message, type) {
    authMessage.textContent = message;
    authMessage.className = `auth-message visible ${type}`;
}


/* Clear the message */

function clearAuthMessage() {
    authMessage.textContent = "";
    authMessage.className = "auth-message";
}


/* Switch between Login and Registration */

function showLoginForm() {
    loginForm.hidden = false;
    registerForm.hidden = true;

    loginTab.classList.add("active");
    registerTab.classList.remove("active");

    loginTab.setAttribute("aria-selected", "true");
    registerTab.setAttribute("aria-selected", "false");

    authTitle.textContent = "Welcome back.";
    authDescription.textContent =
        "Enter your details to access your library account.";

    document.title = "Login | Libra Library";

    clearAuthMessage();
}


function showRegisterForm() {
    loginForm.hidden = true;
    registerForm.hidden = false;

    registerTab.classList.add("active");
    loginTab.classList.remove("active");

    registerTab.setAttribute("aria-selected", "true");
    loginTab.setAttribute("aria-selected", "false");

    authTitle.textContent = "Join the library.";
    authDescription.textContent =
        "Create your account and begin your reading journey.";

    document.title = "Create Account | Libra Library";

    clearAuthMessage();
}


loginTab.addEventListener("click", showLoginForm);
registerTab.addEventListener("click", showRegisterForm);


/* Registration form */

registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const submitButton = registerForm.querySelector(
        'button[type="submit"]'
    );

    const name = document.getElementById("registerName").value.trim();
    const email = document.getElementById("registerEmail").value.trim();
    const phone = document.getElementById("registerPhone").value.trim();
    const password = document.getElementById("registerPassword").value;

    submitButton.disabled = true;
    showAuthMessage("Creating your account...", "success");

    try {
        const response = await fetch("/api/auth/register", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                name,
                email,
                phone,
                password
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Registration failed.");
        }

        registerForm.reset();

        showLoginForm();

        showAuthMessage(
            data.message ||
            "Registration successful. Your account is awaiting librarian approval.",
            "success"
        );

    } catch (error) {
        showAuthMessage(error.message, "error");

    } finally {
        submitButton.disabled = false;
    }
});


/* Login form */

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const submitButton = loginForm.querySelector(
        'button[type="submit"]'
    );

    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;

    submitButton.disabled = true;
    showAuthMessage("Checking your account...", "success");

    try {
        const response = await fetch("/api/auth/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                email,
                password
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Login failed.");
        }

        showAuthMessage(
            data.message || "Login successful.",
            "success"
        );

        if (data.redirect) {
            window.location.href = data.redirect;
        }

    } catch (error) {
        showAuthMessage(error.message, "error");

    } finally {
        submitButton.disabled = false;
    }
});