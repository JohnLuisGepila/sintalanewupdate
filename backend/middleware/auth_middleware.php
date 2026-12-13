<?php

// Start a secure PHP session.
if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        "lifetime" => 0,
        "path" => "/",
        "secure" => !empty($_SERVER["HTTPS"]) &&
                    $_SERVER["HTTPS"] !== "off",
        "httponly" => true,
        "samesite" => "Lax"
    ]);

    session_start();
}

// Load the Supabase request helper.
require_once __DIR__ . "/../helpers/supabase_request.php";

// Reopen the session for writing. requireLogin() releases the session
// early so that the other requests of the same page do not wait in line;
// call this before changing $_SESSION after requireLogin().
function reopenSession() {
    if (session_status() !== PHP_SESSION_ACTIVE) {
        session_start();
    }
}

// Sign the account out of this session (used when it can no longer be verified).
function forgetSessionUser($userId) {
    reopenSession();

    if (($_SESSION["user"]["id"] ?? null) === $userId) {
        unset($_SESSION["user"]);
    }

    session_write_close();
}

// Send a JSON response.
function jsonResponse($success, $message, $data = null, $status = 200) {
    http_response_code($status);
    header("Content-Type: application/json");

    echo json_encode([
        "success" => $success,
        "message" => $message,
        "data" => $data
    ]);
    exit;
}

// Check whether the user is logged in and refresh their account data.
function requireLogin() {
    if (
        !isset($_SESSION["user"]) ||
        empty($_SESSION["user"]["id"])
    ) {
        jsonResponse(false, "Please log in first.", null, 401);
    }

    $userId = $_SESSION["user"]["id"];
    $sessionUser = $_SESSION["user"];

    // Release the session lock before contacting Supabase. PHP lets only
    // one request at a time hold a session, so without this the requests
    // of a page run one after another instead of together.
    session_write_close();

    try {
        // Get the latest account information from Supabase.
        $result = supabaseRequest(
            "GET",
            "users?select=id,full_name,email,role,status,department,is_faculty&id=eq." .
            urlencode($userId)
        );

        $accounts = $result["data"];

        // Account no longer exists.
        if (!is_array($accounts) || count($accounts) !== 1) {
            forgetSessionUser($userId);

            jsonResponse(
                false,
                "Your account could not be verified. Please log in again.",
                null,
                401
            );
        }

        $account = $accounts[0];

        // Account is inactive.
        if ($account["status"] !== "active") {
            forgetSessionUser($userId);

            jsonResponse(
                false,
                "Your account is inactive. Please contact the administrator.",
                null,
                403
            );
        }

        // The latest Supabase information.
        $freshUser = [
            "id" => $account["id"],
            "full_name" => $account["full_name"],
            "email" => $account["email"],
            "role" => $account["role"],
            "department" => $account["department"],
            "is_faculty" => !empty($account["is_faculty"])
        ];

        // Save it to the session only when something changed, and only
        // if the same account is still signed in (not signed out meanwhile).
        if ($freshUser !== $sessionUser) {
            reopenSession();

            if (($_SESSION["user"]["id"] ?? null) === $userId) {
                $_SESSION["user"] = $freshUser;
            }

            session_write_close();
        }

        $_SESSION["user"] = $freshUser;

        return $freshUser;

    } catch (Exception $e) {
        // Fail closed if Supabase cannot verify the account.
        error_log("Account verification failed: " . $e->getMessage());

        jsonResponse(
            false,
            "Unable to verify your account right now. Please try again.",
            null,
            503
        );
    }
}

// Whether an account may use the Faculty workspace:
// Faculty, or an Admin who was promoted from Faculty (is_faculty).
function hasFacultyAccess($user) {
    $role = $user["role"] ?? "";
    return $role === "teacher" || ($role === "admin" && !empty($user["is_faculty"]));
}

// Require Faculty workspace access.
function requireFacultyAccess() {
    $user = requireLogin();

    if (!hasFacultyAccess($user)) {
        jsonResponse(
            false,
            "You are not authorized to access this resource.",
            null,
            403
        );
    }

    return $user;
}

// Require a Student, or an account with Faculty workspace access.
function requireStudentOrFaculty() {
    $user = requireLogin();

    if (($user["role"] ?? "") !== "student" && !hasFacultyAccess($user)) {
        jsonResponse(
            false,
            "You are not authorized to access this resource.",
            null,
            403
        );
    }

    return $user;
}

// Check whether the logged-in user has an allowed role.
function requireRole($allowedRoles) {
    $user = requireLogin();

    if (!in_array($user["role"], $allowedRoles, true)) {
        jsonResponse(
            false,
            "You are not authorized to access this resource.",
            null,
            403
        );
    }

    return $user;
}
?>