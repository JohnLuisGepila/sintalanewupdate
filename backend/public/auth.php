<?php
    require_once __DIR__ . "/../middleware/auth_middleware.php";
    require_once __DIR__ . "/../helpers/supabase_request.php";

    // HELPER: VALIDATE UUID
    function isValidUUID($value) {
        return is_string($value) &&
            preg_match(
                '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i',
                $value
            );
    }
    
        // HELPER: CHECK THAT AN EMAIL IS A PUP ACCOUNT
    // Accepts @pup.edu.ph and PUP addresses such as
    // @iskolarngbayan.pup.edu.ph. Rejects everything else
    // (Gmail, Yahoo, Outlook, and so on).
    function isPupEmail($email) {
        $email = strtolower(trim((string) $email));

        if (filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            return false;
        }

        $domain = substr(strrchr($email, "@"), 1);

        return $domain === "pup.edu.ph"
            || substr($domain, -strlen(".pup.edu.ph")) === ".pup.edu.ph";
    }

    // HELPER: FACULTY, ADMIN AND SUPER ADMIN EMAILS
    // Exactly @pup.edu.ph. Student addresses (@iskolarngbayan.pup.edu.ph)
    // and personal emails are rejected.
    function isStaffEmail($email) {
        $email = strtolower(trim((string) $email));
        return filter_var($email, FILTER_VALIDATE_EMAIL) !== false
            && substr($email, -strlen("@pup.edu.ph")) === "@pup.edu.ph";
    }

    // HELPER: STUDENT EMAILS
    // Exactly @iskolarngbayan.pup.edu.ph.
    function isStudentEmail($email) {
        $email = strtolower(trim((string) $email));
        return filter_var($email, FILTER_VALIDATE_EMAIL) !== false
            && substr($email, -strlen("@iskolarngbayan.pup.edu.ph")) === "@iskolarngbayan.pup.edu.ph";
    }

    const STAFF_EMAIL_ERROR = "Invalid email. Faculty and Admin accounts must use a PUP Webmail address ending in @pup.edu.ph. Student emails (@iskolarngbayan.pup.edu.ph) and personal emails are not allowed.";
    const STUDENT_EMAIL_ERROR = "Invalid email. Student accounts must use a PUP student email ending in @iskolarngbayan.pup.edu.ph.";

    // GET REQUESTS
    if ($_SERVER["REQUEST_METHOD"] === "GET") {
        $action = $_GET["action"] ?? "";
        if ($action === "csrf") {
            if (empty($_SESSION["csrf_token"])) {
                $_SESSION["csrf_token"] = bin2hex(random_bytes(32));
            }
            jsonResponse(true, "CSRF token generated.", [
                "csrf_token" => $_SESSION["csrf_token"]
            ]);
        }

    if ($action === "me") {
        $user = requireLogin();
        jsonResponse(
            true,
            "User session found.",
            $user
        );
    }

    if ($action === "student-profile") {
        $user = requireRole(["student"]);
        $result = supabaseRequest(
            "GET",
            "students?select=id,user_id,student_number,date_of_birth,"
            . "first_name,middle_name,last_name,gender,address,phone,"
            . "guardian_name,guardian_phone,year_level,program"
            . "&user_id=eq." . rawurlencode($user["id"])
            . "&limit=1"
        );

        $students = $result["data"];

        if (!is_array($students) || empty($students)) {
            jsonResponse(
                false,
                "Student profile not found.",
                null,
                404
            );
        }

        jsonResponse(
            true,
            "Student profile retrieved successfully.",
            $students[0]
        );
    }

        jsonResponse(false, "Invalid GET action.", null, 400);
    }

    // POST REQUESTS
    if ($_SERVER["REQUEST_METHOD"] !== "POST") {
        jsonResponse(false, "Method not allowed.", null, 405);
    }

    $input = json_decode(file_get_contents("php://input"), true);

    if (!is_array($input)) {
        jsonResponse(false, "Invalid JSON request.", null, 400);
    }

    $action = $input["action"] ?? "";

    // CSRF VALIDATION
    $csrfToken = $_SERVER["HTTP_X_CSRF_TOKEN"] ?? "";

    if (
        empty($_SESSION["csrf_token"]) ||
        !hash_equals($_SESSION["csrf_token"], $csrfToken)
    ) {
        jsonResponse(false, "Invalid or missing CSRF token.", null, 403);
    }

    try {
        // LOGIN
        if ($action === "login") {
            $loginType = trim($input["login_type"] ?? "");
            $password = $input["password"] ?? "";

            if ($password === "") {
                jsonResponse(false, "Password is required.", null, 422);
            }

            $account = null;

            if ($loginType === "student") {
                $studentNumber = trim($input["student_number"] ?? "");
                $birthday = trim($input["birthday"] ?? "");

                if ($studentNumber === "" || $birthday === "") {
                    jsonResponse(false, "Student Number, Birthday, and Password are required.", null, 422);
                }

                $date = DateTime::createFromFormat("!Y-m-d", $birthday);

                if (!$date || $date->format("Y-m-d") !== $birthday) {
                    jsonResponse(false, "Please enter a valid birthday.", null, 422);
                }

                $studentResult = supabaseRequest(
                    "GET",
                    "students?select=user_id"
                    . "&student_number=eq." . rawurlencode($studentNumber)
                    . "&date_of_birth=eq." . rawurlencode($birthday)
                    . "&limit=1"
                );

                $students = $studentResult["data"];

                if (
                    !is_array($students) ||
                    empty($students) ||
                    empty($students[0]["user_id"])
                ) {
                    jsonResponse(false, "Invalid Student Number, Birthday, or Password.", null, 401);
                }

                $userResult = supabaseRequest(
                    "GET",
                    "users?select=id,full_name,email,password_hash,role,status,department,is_faculty"
                    . "&id=eq." . rawurlencode($students[0]["user_id"])
                    . "&limit=1"
                );

                $users = $userResult["data"];

                if (!is_array($users) || empty($users)) {
                    jsonResponse(false, "Invalid Student Number, Birthday, or Password.", null, 401);
                }

                $account = $users[0];

                if ($account["role"] !== "student") {
                    jsonResponse(false, "Invalid login method.", null, 403);
                }
            }

            elseif ($loginType === "faculty") {
                $email = strtolower(trim($input["email"] ?? ""));
                if ($email === "") {
                    jsonResponse(false, "Email and Password are required.", null, 422);
                }

                // Only PUP accounts may sign in. This runs BEFORE
                // the database lookup, so personal emails are
                // rejected without reaching Supabase.
                if (isStudentEmail($email)) {
                    jsonResponse(
                        false,
                        "Student accounts sign in on the Student tab with their Student Number.",
                        null,
                        422
                    );
                }
                if (!isStaffEmail($email)) {
                    jsonResponse(
                        false,
                        "Invalid email. Please use your PUP Webmail account (@pup.edu.ph). Personal email addresses are not allowed.",
                        null,
                        422
                    );
                }

                $result = supabaseRequest(
                    "GET",
                    "users?select=id,full_name,email,password_hash,role,status,department,is_faculty"
                    . "&email=eq." . rawurlencode($email)
                    . "&limit=1"
                );

                $users = $result["data"];
                if (!is_array($users) || empty($users)) {
                    jsonResponse(false, "Invalid email or password.", null, 401);
                }
                $account = $users[0];
                if (!in_array($account["role"], ["super_admin", "admin", "teacher"], true)) {
                    jsonResponse(false, "Invalid login method.", null, 403);
                }
            }

            else {
                jsonResponse(false, "Please select a valid login method.", null, 422);
            }

            if (!password_verify($password, $account["password_hash"])) {
                jsonResponse(
                    false,
                    ($loginType === "student")
                        ? "Invalid Student Number, Birthday, or Password."
                        : "Invalid email or password.",
                    null,
                    401
                );
            }

            if ($account["status"] !== "active") {
                jsonResponse(false, "Your account is inactive. Please contact the Super Administrator.", null, 403);
            }

            session_regenerate_id(true);

            $_SESSION["user"] = [
                "id" => $account["id"],
                "full_name" => $account["full_name"],
                "email" => $account["email"],
                "role" => $account["role"],
                "department" => $account["department"],
                "is_faculty" => !empty($account["is_faculty"])
            ];

            $_SESSION["csrf_token"] = bin2hex(random_bytes(32));

            jsonResponse(true, "Login successful.", [
                "user" => $_SESSION["user"],
                "csrf_token" => $_SESSION["csrf_token"]
            ]);
        }
        // GET ALL ACCOUNTS (Super Admin dashboard)
        // SUPER ADMIN ONLY. Never returns password hashes.
        if ($action === "get-accounts") {
            requireRole(["super_admin"]);

            $result = supabaseRequest(
                "GET",
                "users?select=id,full_name,email,role,status,department,is_faculty,created_at"
                . "&order=full_name.asc"
            );

            jsonResponse(
                true,
                "Accounts retrieved successfully.",
                is_array($result["data"]) ? $result["data"] : []
            );
        }

        
        // CREATE STUDENT ACCOUNT WITH FULL DETAILS
        // SUPER ADMIN AND ADMIN. The server generates the next free
        // Student Number for the current year (YYYY-NNNNN-MN-0).
        if ($action === "create-student") {
            requireRole(["super_admin", "admin"]);

            $readText = function ($key) use ($input) {
                $value = $input[$key] ?? "";
                if (!is_string($value)) {
                    jsonResponse(false, "Invalid value for " . str_replace("_", " ", $key) . ".", null, 422);
                }
                return trim($value);
            };

            $firstName = $readText("first_name");
            $middleName = $readText("middle_name");
            $lastName = $readText("last_name");
            $email = strtolower($readText("email"));
            $password = $input["password"] ?? "";
            $birthday = $readText("birthday");
            $gender = $readText("gender");
            $yearLevel = $readText("year_level");
            $program = $readText("program");
            $phone = $readText("phone");
            $address = $readText("address");
            $guardianName = $readText("guardian_name");
            $guardianPhone = $readText("guardian_phone");

            // Every field except the middle name is required.
            $required = [
                "First name" => $firstName,
                "Last name" => $lastName,
                "Email" => $email,
                "Birthday" => $birthday,
                "Gender" => $gender,
                "Year level" => $yearLevel,
                "Program" => $program,
                "Phone number" => $phone,
                "Address" => $address,
                "Guardian name" => $guardianName,
                "Guardian phone" => $guardianPhone
            ];
            foreach ($required as $label => $value) {
                if ($value === "") {
                    jsonResponse(false, $label . " is required.", null, 422);
                }
            }

            if (mb_strlen($firstName) > 100 || mb_strlen($middleName) > 100 || mb_strlen($lastName) > 100) {
                jsonResponse(false, "Names must not exceed 100 characters.", null, 422);
            }

            // Students must use their PUP student email.
            $studentDomain = "@iskolarngbayan.pup.edu.ph";
            if (
                !filter_var($email, FILTER_VALIDATE_EMAIL) ||
                substr($email, -strlen($studentDomain)) !== $studentDomain
            ) {
                jsonResponse(false, "Invalid email. Student accounts must use a PUP student email ending in @iskolarngbayan.pup.edu.ph.", null, 422);
            }

            if (!is_string($password) || strlen($password) < 8 || strlen($password) > 72) {
                jsonResponse(false, "The temporary password must have 8 to 72 characters.", null, 422);
            }

            $manila = new DateTimeZone("Asia/Manila");
            $birthDate = DateTime::createFromFormat("!Y-m-d", $birthday, $manila);
            $today = new DateTime("today", $manila);
            if (
                !$birthDate ||
                $birthDate->format("Y-m-d") !== $birthday ||
                $birthDate > $today ||
                (int) $birthDate->format("Y") < 1900
            ) {
                jsonResponse(false, "Please enter a valid birthday.", null, 422);
            }

            if (!in_array($gender, ["Male", "Female", "Prefer not to say", "Other"], true)) {
                jsonResponse(false, "Please choose a valid gender.", null, 422);
            }

            if (!in_array($yearLevel, ["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year"], true)) {
                jsonResponse(false, "Please choose a valid year level.", null, 422);
            }

            if (mb_strlen($program) > 255 || mb_strlen($guardianName) > 255 || mb_strlen($address) > 1000) {
                jsonResponse(false, "One of the details is too long.", null, 422);
            }

            foreach ([$phone, $guardianPhone] as $number) {
                if (!preg_match('/^[0-9+().\s-]{7,30}$/', $number)) {
                    jsonResponse(false, "Please enter valid phone numbers (digits, spaces, + - ( ) only).", null, 422);
                }
            }

            // The email must not belong to another account.
            $existing = supabaseRequest(
                "GET",
                "users?select=id&email=eq." . rawurlencode($email) . "&limit=1"
            );
            if (!empty($existing["data"])) {
                jsonResponse(false, "An account with this email already exists.", null, 409);
            }

            $fullName = implode(" ", array_filter(
                [$firstName, $middleName, $lastName],
                function ($value) { return $value !== ""; }
            ));

            // 1. Create the login account and its linked student record.
            supabaseRequest(
                "POST",
                "rpc/create_student_account",
                [
                    "p_full_name" => $fullName,
                    "p_email" => $email,
                    "p_password_hash" => password_hash($password, PASSWORD_DEFAULT),
                    "p_status" => "active"
                ]
            );

            // 2. Find the new student record.
            $userResult = supabaseRequest(
                "GET",
                "users?select=id&email=eq." . rawurlencode($email) . "&limit=1"
            );
            $userId = $userResult["data"][0]["id"] ?? null;

            $studentId = null;
            if ($userId) {
                $studentResult = supabaseRequest(
                    "GET",
                    "students?select=id&user_id=eq." . rawurlencode($userId) . "&limit=1"
                );
                $studentId = $studentResult["data"][0]["id"] ?? null;
            }

            if (!$studentId) {
                jsonResponse(false, "The account was created, but its student record could not be found. Open Student details to finish.", null, 500);
            }

            // 3. Save the details with the next free Student Number for this year.
            // Campus code: SINTALA serves the Main campus (MN) only for now.
            // To support another campus later, change this line.
            $campusCode = "MN";
            $year = (new DateTime("now", $manila))->format("Y");
            $details = [
                "first_name" => $firstName,
                "middle_name" => ($middleName !== "") ? $middleName : null,
                "last_name" => $lastName,
                "date_of_birth" => $birthday,
                "gender" => $gender,
                "year_level" => $yearLevel,
                "program" => $program,
                "phone" => $phone,
                "address" => $address,
                "guardian_name" => $guardianName,
                "guardian_phone" => $guardianPhone,
                "updated_at" => date("c")
            ];

            $studentNumber = null;

            try {
                for ($attempt = 0; $attempt < 5 && $studentNumber === null; $attempt++) {
                    $numbers = supabaseRequest(
                        "GET",
                        "students?select=student_number&student_number=like."
                        . rawurlencode($year . "-*")
                    );

                    $highest = 0;
                    foreach ($numbers["data"] ?? [] as $row) {
                        if (preg_match('/^\d{4}-(\d{5})-[A-Z]{2}-\d$/', (string) ($row["student_number"] ?? ""), $match)) {
                            $highest = max($highest, (int) $match[1]);
                        }
                    }

                    if ($highest >= 99999) {
                        break;
                    }

                    $candidate = sprintf("%s-%05d-%s-0", $year, $highest + 1, $campusCode);

                    try {
                        supabaseRequest(
                            "PATCH",
                            "students?id=eq." . rawurlencode($studentId),
                            $details + ["student_number" => $candidate]
                        );
                        $studentNumber = $candidate;
                    } catch (Exception $e) {
                        // Someone took this number at the same moment: try the next one.
                        if (stripos($e->getMessage(), "duplicate key") === false) {
                            throw $e;
                        }
                    }
                }
            } catch (Exception $e) {
                error_log("Student details could not be saved: " . $e->getMessage());
                jsonResponse(false, "The account was created, but its details could not be saved. Open Student details to finish.", null, 500);
            }

            if ($studentNumber === null) {
                jsonResponse(false, "The account was created, but a Student Number could not be assigned. Open Student details to assign one.", null, 409);
            }

            jsonResponse(true, "Student account created.", [
                "student_id" => $studentId,
                "user_id" => $userId,
                "full_name" => $fullName,
                "email" => $email,
                "student_number" => $studentNumber
            ], 201);
        }

        // GET ACTIVE FACULTY ACCOUNTS
        // SUPER ADMIN ONLY
        if ($action === "get-faculty") {

            requireRole(["super_admin", "admin"]);

            $result = supabaseRequest(
                "GET",
                "users?select=id,full_name,email,department,role,status"
                . "&role=eq.teacher"
                . "&status=eq.active"
                . "&order=full_name.asc"
            );

            jsonResponse(true, "Faculty accounts retrieved successfully.", $result["data"]);
        }

        // PROMOTE FACULTY TO ADMIN
        // SUPER ADMIN ONLY
        if ($action === "promote-faculty") {
            requireRole(["super_admin"]);
            $userId = trim($input["user_id"] ?? "");

            if (!isValidUUID($userId)) {
                jsonResponse(false, "Invalid Faculty account ID.", null, 422);
            }

            $result = supabaseRequest(
                "GET",
                "users?select=id,full_name,email,role,status,department&id=eq."
                . rawurlencode($userId) . "&limit=1"
            );

            $accounts = $result["data"];

            if (!is_array($accounts) || empty($accounts)) {
                jsonResponse(false, "Faculty account not found.", null, 404);
            }

            $faculty = $accounts[0];

            if ($faculty["role"] !== "teacher") {
                jsonResponse(false, "Only Faculty accounts can be promoted.", null, 403);
            }

            if ($faculty["status"] !== "active") {
                jsonResponse(false, "Only active Faculty accounts can be promoted.", null, 403);
            }

            supabaseRequest(
                "PATCH",
                "users?id=eq." . rawurlencode($userId),
                [
                    "role" => "admin",
                    "is_faculty" => true,
                    "updated_at" => date("c")
                ]
            );

            jsonResponse(true, "Faculty member successfully promoted to Admin. They keep their Faculty access.", [
                "id" => $faculty["id"],
                "full_name" => $faculty["full_name"],
                "email" => $faculty["email"],
                "role" => "admin",
                "is_faculty" => true,
                "status" => "active",
                "department" => $faculty["department"]
            ]);
        }

        // GET ACTIVE ADMIN ACCOUNTS
        // SUPER ADMIN ONLY
        if ($action === "get-admins") {
            requireRole(["super_admin"]);
            $result = supabaseRequest(
                "GET",
                "users?select=id,full_name,email,department,role,status"
                . "&role=eq.admin"
                . "&status=eq.active"
                . "&order=full_name.asc"
            );
            jsonResponse(true, "Admin accounts retrieved successfully.", $result["data"]);
        }

        // DEMOTE ADMIN TO FACULTY
        // SUPER ADMIN ONLY
        if ($action === "demote-admin") {
            requireRole(["super_admin"]);
            $userId = trim($input["user_id"] ?? "");
            if (!isValidUUID($userId)) {
                jsonResponse(false, "Invalid Admin account ID.", null, 422);
            }
            $result = supabaseRequest(
                "GET",
                "users?select=id,full_name,email,role,status,department&id=eq."
                . rawurlencode($userId) . "&limit=1"
            );

            $accounts = $result["data"];
            if (!is_array($accounts) || empty($accounts)) {
                jsonResponse(false, "Admin account not found.", null, 404);
            }

            $admin = $accounts[0];
            if ($admin["role"] !== "admin") {
                jsonResponse(false, "Only Admin accounts can be demoted.", null, 403);
            }

            if ($admin["status"] !== "active") {
                jsonResponse(false, "Only active Admin accounts can be demoted.", null, 403);
            }

            supabaseRequest(
                "PATCH",
                "users?id=eq." . rawurlencode($userId),
                [
                    "role" => "teacher",
                    "is_faculty" => true,
                    "updated_at" => date("c")
                ]
            );

            jsonResponse(true, "Admin successfully demoted to Faculty.", [
                "id" => $admin["id"],
                "full_name" => $admin["full_name"],
                "email" => $admin["email"],
                "role" => "teacher",
                "is_faculty" => true,
                "status" => "active",
                "department" => $admin["department"]
            ]);
        }

        // GET STUDENT ACCOUNTS
        // SUPER ADMIN ONLY
        if ($action === "get-students") {
            requireRole(["super_admin", "admin"]);
            $result = supabaseRequest(
                "GET",
                "students?select=id,user_id,student_number,date_of_birth,"
                . "first_name,middle_name,last_name,gender,address,phone,"
                . "guardian_name,guardian_phone,year_level,program"
                . "&order=last_name.asc,first_name.asc"
            );

            $students = $result["data"];

            if (!is_array($students)) {
                $students = [];
            }

            foreach ($students as &$student) {
                $student["email"] = null;
                $student["status"] = null;
                if (!empty($student["user_id"])) {
                    $userResult = supabaseRequest(
                        "GET",
                        "users?select=email,status&id=eq."
                        . rawurlencode($student["user_id"])
                        . "&limit=1"
                    );
                    $users = $userResult["data"];
                    if (is_array($users) && !empty($users)) {
                        $student["email"] = $users[0]["email"];
                        $student["status"] = $users[0]["status"];
                    }
                }
            }
            unset($student);
            jsonResponse(true, "Student accounts retrieved successfully.", $students);
        }

        // ASSIGN / UPDATE STUDENT INFORMATION
        // SUPER ADMIN ONLY
        if ($action === "assign-student-info") {
            requireRole(["super_admin"]);
            $studentId = trim($input["student_id"] ?? "");
            $studentNumber = trim($input["student_number"] ?? "");
            $birthday = trim($input["birthday"] ?? "");

            if (!isValidUUID($studentId)) {
                jsonResponse(false, "Invalid student record ID.", null, 422);
            }
            if ($studentNumber === "" || $birthday === "") {
                jsonResponse(false, "Student Number and Birthday are required.", null, 422);
            }
            if (strlen($studentNumber) > 100) {
                jsonResponse(false, "Student Number is too long.", null, 422);
            }
            $date = DateTime::createFromFormat("!Y-m-d", $birthday);

            if (!$date || $date->format("Y-m-d") !== $birthday) {
                jsonResponse(false, "Please enter a valid birthday.", null, 422);
            }

            // Optional student information fields.
            $optionalFields = [
                "gender",
                "address",
                "phone",
                "guardian_name",
                "guardian_phone",
                "year_level",
                "program"
            ];

            $studentData = [
                "student_number" => $studentNumber,
                "date_of_birth" => $birthday,
                "updated_at" => date("c")
            ];

            foreach ($optionalFields as $field) {
                $value = $input[$field] ?? "";
                if (!is_string($value)) {
                    jsonResponse(false, "Invalid value for " . $field . ".", null, 422);
                }
                $value = trim($value);
                if ($field !== "address" && strlen($value) > 255) {
                    jsonResponse(false, ucfirst(str_replace("_", " ", $field)) . " must not exceed 255 characters.", null, 422);
                }
                $studentData[$field] = ($value === "") ? null : $value;
            }

            // Verify student record exists.
            $studentResult = supabaseRequest(
                "GET",
                "students?select=id,user_id,first_name,middle_name,last_name"
                . "&id=eq." . rawurlencode($studentId)
                . "&limit=1"
            );

            $studentRecords = $studentResult["data"];

            if (!is_array($studentRecords) || empty($studentRecords)) {
                jsonResponse(false, "Student record not found.", null, 404);
            }

            $student = $studentRecords[0];

            if (empty($student["user_id"])) {
                jsonResponse(false, "This student record has no linked user account.", null, 409);
            }

            // Check whether the Student Number belongs to another student.
            $duplicateResult = supabaseRequest(
                "GET",
                "students?select=id"
                . "&student_number=eq." . rawurlencode($studentNumber)
                . "&id=neq." . rawurlencode($studentId)
                . "&limit=1"
            );

            if (!empty($duplicateResult["data"])) {
                jsonResponse(false, "This Student Number is already assigned to another student.", null, 409);
            }

            // Update student information.
            supabaseRequest(
                "PATCH",
                "students?id=eq." . rawurlencode($studentId),
                $studentData
            );

            jsonResponse(true, "Student information updated successfully.", [
                "student_id" => $studentId,
                "user_id" => $student["user_id"],
                "student_number" => $studentNumber,
                "date_of_birth" => $birthday,
                "first_name" => $student["first_name"],
                "middle_name" => $student["middle_name"],
                "last_name" => $student["last_name"],
                "gender" => $studentData["gender"],
                "address" => $studentData["address"],
                "phone" => $studentData["phone"],
                "guardian_name" => $studentData["guardian_name"],
                "guardian_phone" => $studentData["guardian_phone"],
                "year_level" => $studentData["year_level"],
                "program" => $studentData["program"]
            ]);
        }

        // ==========================================
// CREATE SYSTEM BACKUP
// SUPER ADMIN ONLY
// ==========================================

if ($action === "create-system-backup") {

    $user = requireRole(["super_admin"]);

    header("Cache-Control: no-store, private");
    header("Pragma: no-cache");

    try {

        $result = supabaseRequest(
            "POST",
            "rpc/create_system_backup",
            [
                "p_user_id" => $user["id"]
            ]
        );

        $backup = $result["data"] ?? null;

        if (
            !is_array($backup) ||
            ($backup["application"] ?? "") !== "SINTALA" ||
            ($backup["schema_version"] ?? null) !== 1 ||
            !isset($backup["tables"]) ||
            !isset($backup["record_counts"])
        ) {
            jsonResponse(
                false,
                "Unable to verify the generated backup.",
                null,
                500
            );
        }

        jsonResponse(
            true,
            "System backup created successfully.",
            $backup
        );

    } catch (Exception $error) {

        error_log("System backup operation failed.");

        jsonResponse(
            false,
            "Unable to create the system backup.",
            null,
            500
        );
    }
}


// ==========================================
// RESTORE SYSTEM BACKUP
// SUPER ADMIN ONLY
// ==========================================

if ($action === "restore-system-backup") {

    $user = requireRole(["super_admin"]);

    header("Cache-Control: no-store, private");
    header("Pragma: no-cache");

    // Require explicit restoration confirmation.
    if (($input["confirm_restore"] ?? false) !== true) {

        jsonResponse(
            false,
            "Explicit restoration confirmation is required.",
            null,
            422
        );
    }

    $backup = $input["backup"] ?? null;

    // Validate the backup structure.
    if (
        !is_array($backup) ||
        ($backup["application"] ?? "") !== "SINTALA" ||
        ($backup["backup_type"] ?? "") !== "application_data" ||
        ($backup["schema_version"] ?? null) !== 1 ||
        ($backup["table_count"] ?? null) !== 15 ||
        !isset($backup["tables"]) ||
        !is_array($backup["tables"]) ||
        !isset($backup["record_counts"]) ||
        !is_array($backup["record_counts"])
    ) {

        jsonResponse(
            false,
            "Invalid or unsupported SINTALA backup file.",
            null,
            422
        );
    }

    // Limit backup payload to 10 MB.
    $encodedBackup = json_encode($backup);

    if ($encodedBackup === false) {

        jsonResponse(
            false,
            "Invalid backup data.",
            null,
            422
        );
    }

    if (strlen($encodedBackup) > 10 * 1024 * 1024) {

        jsonResponse(
            false,
            "Backup files must be 10 MB or smaller.",
            null,
            413
        );
    }

    $allowedTables = [
        "users",
        "students",
        "subjects",
        "curriculum_subjects",
        "curriculum_prerequisites",
        "subject_prerequisites",
        "classes",
        "enrollments",
        "class_assessments",
        "grades",
        "faculty_availability",
        "appointments",
        "interventions",
        "notifications",
        "academic_standing_tracking"
    ];

    if (
        count($backup["tables"]) !== count($allowedTables) ||
        count($backup["record_counts"]) !== count($allowedTables)
    ) {

        jsonResponse(
            false,
            "Invalid number of backup tables.",
            null,
            422
        );
    }

    // Verify all required tables and record counts.
    foreach ($allowedTables as $table) {

        $rows = $backup["tables"][$table] ?? null;

        if (
            !is_array($rows) ||
            array_values($rows) !== $rows
        ) {

            jsonResponse(
                false,
                "Missing or invalid backup table: " . $table,
                null,
                422
            );
        }

        $expectedCount =
            $backup["record_counts"][$table] ?? null;

        if (
            !is_int($expectedCount) ||
            $expectedCount !== count($rows)
        ) {

            jsonResponse(
                false,
                "Backup record count mismatch: " . $table,
                null,
                422
            );
        }

        foreach ($rows as $row) {

            if (!is_array($row)) {

                jsonResponse(
                    false,
                    "Invalid backup record in " . $table,
                    null,
                    422
                );
            }

            if (
                array_key_exists("password", $row) ||
                array_key_exists("password_hash", $row)
            ) {

                jsonResponse(
                    false,
                    "Backup files must not contain credentials.",
                    null,
                    422
                );
            }
        }
    }

    // Execute the transactional restoration.
    try {

        $result = supabaseRequest(
            "POST",
            "rpc/restore_system_backup",
            [
                "p_user_id" => $user["id"],
                "p_backup" => $backup
            ]
        );

        $summary = $result["data"] ?? null;

        if (
            !is_array($summary) ||
            !isset($summary["restored_tables"]) ||
            !isset($summary["tracking_recalculated"]) ||
            ($summary["records_deleted"] ?? null) !== 0 ||
            ($summary["user_accounts_preserved"] ?? false) !== true
        ) {

            jsonResponse(
                false,
                "Unable to confirm restoration results. "
                . "Verify the database before retrying.",
                null,
                500
            );
        }

        jsonResponse(
            true,
            "System backup restored successfully.",
            $summary
        );

    } catch (Exception $error) {

        error_log("System restoration operation failed.");

        jsonResponse(
            false,
            "Restoration could not be confirmed. "
            . "Verify the database before retrying.",
            null,
            500
        );
    }
}

        // CREATE USER
        if ($action === "create-user") {
            $creator = requireRole(["super_admin", "admin"]);
            $fullName = trim($input["full_name"] ?? "");
            $email = strtolower(trim($input["email"] ?? ""));
            $password = $input["password"] ?? "";
            $role = trim($input["role"] ?? "");
            $department = trim($input["department"] ?? "");

            if ($fullName === "" || $email === "" || $password === "" || $role === "") {
                jsonResponse(false, "Please complete all required fields.", null, 422);
            }
            if (strlen($fullName) > 255) {
                jsonResponse(false, "Full name is too long.", null, 422);
            }
            if (count(preg_split('/\s+/', trim($fullName))) < 2) {
                jsonResponse(false, "Please provide at least a first name and last name.", null, 422);
            }
            if (!in_array($role, ["admin", "teacher", "student"], true)) {
                jsonResponse(false, "Invalid account role.", null, 422);
            }
            // Faculty and Admins: @pup.edu.ph only. Students: @iskolarngbayan.pup.edu.ph only.
            if ($role === "student" ? !isStudentEmail($email) : !isStaffEmail($email)) {
                jsonResponse(false, $role === "student" ? STUDENT_EMAIL_ERROR : STAFF_EMAIL_ERROR, null, 422);
            }
            if (strlen($password) < 8) {
                jsonResponse(false, "Password must contain at least 8 characters.", null, 422);
            }
            if ($creator["role"] === "admin" && $role !== "student") {
                jsonResponse(false, "Admins are only allowed to create Student accounts.", null, 403);
            }
            if (
                in_array($role, ["admin", "teacher"], true) &&
                $creator["role"] !== "super_admin"
            ) {
                jsonResponse(false, "Only the Super Admin can create Faculty and Admin accounts.", null, 403);
            }
            if (
                in_array($role, ["admin", "teacher"], true) &&
                $department === ""
            ) {
                jsonResponse(false, "Department is required for this account.", null, 422);
            }
            if (strlen($department) > 150) {
                jsonResponse(false, "Department must not exceed 150 characters.", null, 422);
            }
            $existing = supabaseRequest(
                "GET",
                "users?select=id&email=eq." . rawurlencode($email) . "&limit=1"
            );
            if (!empty($existing["data"])) {
                jsonResponse(false, "An account with this email already exists.", null, 409);
            }

            $passwordHash = password_hash($password, PASSWORD_DEFAULT);
            if ($role === "student") {
                $created = supabaseRequest(
                    "POST",
                    "rpc/create_student_account",
                    [
                        "p_full_name" => $fullName,
                        "p_email" => strtolower($email),
                        "p_password_hash" => $passwordHash,
                        "p_status" => "active"
                    ]
                );
                jsonResponse(
                    true,
                    "Student account and linked student record created successfully. Student Number and Birthday must be assigned by the Super Admin before the student can log in.",
                    $created["data"],
                    201
                );
            }

            $status = ($role === "admin") ? "inactive" : "active";

            $newUser = [
                "full_name" => $fullName,
                "email" => strtolower($email),
                "password_hash" => $passwordHash,
                "role" => $role,
                "status" => $status,
                "department" => $department,
                // Faculty accounts have Faculty access; Admins created here do not.
                "is_faculty" => ($role === "teacher"),
                "created_at" => date("c"),
                "updated_at" => date("c")
            ];

            $created = supabaseRequest("POST", "users", $newUser);
            jsonResponse(
                true,
                ($role === "admin")
                    ? "Admin account created. Super Admin authorization is required before login."
                    : "Faculty account created successfully.",
                $created["data"],
                201
            );
        }

        // AUTHORIZE NEW ADMIN ACCOUNT
        // SUPER ADMIN ONLY
        if ($action === "authorize-admin") {
            requireRole(["super_admin"]);
            $userId = trim($input["user_id"] ?? "");
            if (!isValidUUID($userId)) {
                jsonResponse(false, "Invalid account ID.", null, 422);
            }

            $result = supabaseRequest(
                "GET",
                "users?select=id,full_name,email,role,status&id=eq."
                . rawurlencode($userId) . "&limit=1"
            );

            $accounts = $result["data"];

            if (!is_array($accounts) || empty($accounts)) {
                jsonResponse(false, "Account not found.", null, 404);
            }

            $account = $accounts[0];

            if ($account["role"] !== "admin") {
                jsonResponse(false, "This account is not an Admin account.", null, 403);
            }

            if ($account["status"] !== "inactive") {
                jsonResponse(false, "This Admin account is already active.", null, 409);
            }

            supabaseRequest(
                "PATCH",
                "users?id=eq." . rawurlencode($userId),
                [
                    "status" => "active",
                    "updated_at" => date("c")
                ]
            );

            jsonResponse(true, "Admin account authorized successfully.", [
                "id" => $account["id"],
                "full_name" => $account["full_name"],
                "email" => $account["email"],
                "role" => "admin",
                "status" => "active"
            ]);
        }

        // UPDATE OWN PROFILE
if ($action === "update-profile") {

    // Students, Faculty, and Admins who are also Faculty.
    $user = requireStudentOrFaculty();

    $allowedFields = [
        "action",
        "first",
        "middle",
        "last",
        "email",
        "mobile",
        "address"
    ];

    if ($user["role"] !== "student") {
        $allowedFields = [
            "action",
            "first",
            "last",
            "email"
        ];
    }

    foreach ($input as $key => $value) {
        if (!in_array($key, $allowedFields, true)) {
            jsonResponse(
                false,
                "This profile field cannot be modified.",
                null,
                422
            );
        }

        if (!is_string($value)) {
            jsonResponse(
                false,
                "Invalid profile information.",
                null,
                422
            );
        }
    }

    $first = trim($input["first"] ?? "");
    $middle = trim($input["middle"] ?? "");
    $last = trim($input["last"] ?? "");
    $email = strtolower(trim($input["email"] ?? ""));
    $mobile = trim($input["mobile"] ?? "");
    $address = trim($input["address"] ?? "");

    if ($first === "" || $last === "" || $email === "") {
        jsonResponse(
            false,
            "First name, last name, and email are required.",
            null,
            422
        );
    }

    
    // Students keep an @iskolarngbayan.pup.edu.ph address;
    // Faculty, Admins and the Super Admin keep an @pup.edu.ph address.
    $isStudentAccount = ($user["role"] ?? "") === "student";
    if ($isStudentAccount ? !isStudentEmail($email) : !isStaffEmail($email)) {
        jsonResponse(
            false,
            $isStudentAccount ? STUDENT_EMAIL_ERROR : STAFF_EMAIL_ERROR,
            null,
            422
        );
    }

    if (
        mb_strlen($first) > 100 ||
        mb_strlen($middle) > 100 ||
        mb_strlen($last) > 100
    ) {
        jsonResponse(
            false,
            "Name exceeds the allowed length.",
            null,
            422
        );
    }

    $fullName = implode(" ", array_filter(
        [$first, $middle, $last],
        function ($value) {
            return $value !== "";
        }
    ));

    if (mb_strlen($fullName) > 150) {
        jsonResponse(
            false,
            "Full name must not exceed 150 characters.",
            null,
            422
        );
    }

    if (
        mb_strlen($mobile) > 30 ||
        mb_strlen($address) > 1000
    ) {
        jsonResponse(
            false,
            "Mobile number or address is too long.",
            null,
            422
        );
    }

    if (
        $mobile !== "" &&
        !preg_match('/^[0-9+().\s-]+$/', $mobile)
    ) {
        jsonResponse(
            false,
            "Please enter a valid mobile number.",
            null,
            422
        );
    }

    try {
        $result = supabaseRequest(
            "POST",
            "rpc/update_own_profile",
            [
                "p_user_id" => $user["id"],
                "p_first_name" => $first,
                "p_middle_name" => $middle,
                "p_last_name" => $last,
                "p_email" => $email,
                "p_phone" => $mobile,
                "p_address" => $address
            ]
        );
    } catch (Exception $e) {

        if (
            stripos($e->getMessage(), "already in use") !== false ||
            stripos($e->getMessage(), "duplicate key") !== false
        ) {
            jsonResponse(
                false,
                "This email address is already in use.",
                null,
                409
            );
        }

        throw $e;
    }

    $updated = $result["data"];

    if (
        !is_array($updated) ||
        empty($updated["user"])
    ) {
        throw new RuntimeException(
            "Invalid profile update response."
        );
    }

    // Keep the Faculty-access marker in the session and the response.
    $updated["user"]["is_faculty"] = !empty($user["is_faculty"]);
    reopenSession();
    $_SESSION["user"] = $updated["user"];
    session_write_close();

    jsonResponse(
        true,
        "Profile updated successfully.",
        $updated
    );
}

// CHANGE OWN PASSWORD
if ($action === "change-password") {

    // Students, Faculty, and Admins who are also Faculty.
    $user = requireStudentOrFaculty();

    $currentPassword = $input["current_password"] ?? "";
    $newPassword = $input["new_password"] ?? "";
    $confirmPassword = $input["confirm_password"] ?? "";

    if (
        !is_string($currentPassword) ||
        !is_string($newPassword) ||
        !is_string($confirmPassword)
    ) {
        jsonResponse(
            false,
            "Invalid password information.",
            null,
            422
        );
    }

    if ($currentPassword === "") {
        jsonResponse(
            false,
            "Current password is required.",
            null,
            422
        );
    }

    if (
        mb_strlen($newPassword) < 8 ||
        strlen($newPassword) > 72 ||
        strpos($newPassword, "\0") !== false
    ) {
        jsonResponse(
            false,
            "New password must contain at least 8 characters and must not exceed 72 bytes.",
            null,
            422
        );
    }

    if ($newPassword !== $confirmPassword) {
        jsonResponse(
            false,
            "The new passwords do not match.",
            null,
            422
        );
    }

    $result = supabaseRequest(
        "GET",
        "users?select=id,password_hash,status,role"
        . "&id=eq." . rawurlencode($user["id"])
        . "&limit=1"
    );

    $accounts = $result["data"];

    if (!is_array($accounts) || count($accounts) !== 1) {
        jsonResponse(
            false,
            "Account could not be verified.",
            null,
            404
        );
    }

    $account = $accounts[0];

    if (
        $account["status"] !== "active" ||
        $account["role"] !== $user["role"]
    ) {
        jsonResponse(
            false,
            "Account is not authorized.",
            null,
            403
        );
    }

    if (!password_verify(
        $currentPassword,
        $account["password_hash"]
    )) {
        jsonResponse(
            false,
            "The current password is incorrect.",
            null,
            422
        );
    }

    if (password_verify(
        $newPassword,
        $account["password_hash"]
    )) {
        jsonResponse(
            false,
            "New password must be different from the current password.",
            null,
            422
        );
    }

    $passwordHash = password_hash(
        $newPassword,
        PASSWORD_DEFAULT
    );

    if ($passwordHash === false) {
        throw new RuntimeException(
            "Unable to hash password."
        );
    }

    $updated = supabaseRequest(
        "PATCH",
        "users?id=eq." . rawurlencode($user["id"])
        . "&status=eq.active"
        . "&role=eq." . rawurlencode($user["role"])
        . "&password_hash=eq."
        . rawurlencode($account["password_hash"])
        . "&select=id",
        [
            "password_hash" => $passwordHash,
            "updated_at" => date("c")
        ],
        "return=representation"
    );

    if (
        !is_array($updated["data"]) ||
        count($updated["data"]) !== 1
    ) {
        jsonResponse(
            false,
            "Account information has changed. Please try again.",
            null,
            409
        );
    }

    reopenSession();
    session_regenerate_id(true);
    session_write_close();

    jsonResponse(
        true,
        "Password changed successfully."
    );
}

        // LOGOUT
        if ($action === "logout") {

            $_SESSION = [];

            if (ini_get("session.use_cookies")) {
                $params = session_get_cookie_params();

                setcookie(
                    session_name(),
                    "",
                    time() - 42000,
                    $params["path"],
                    $params["domain"],
                    $params["secure"],
                    $params["httponly"]
                );
            }

            session_destroy();
            jsonResponse(true, "Logged out successfully.");
        }
        jsonResponse(false, "Invalid POST action.", null, 400);
    } 
    catch (Exception $e) {
        error_log("Authentication error: " . $e->getMessage());
        jsonResponse(
            false,
            "A server error occurred. Please try again.",
            null,
            500
        );
    }