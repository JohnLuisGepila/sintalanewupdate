<?php
require_once __DIR__ . "/../middleware/auth_middleware.php";
require_once __DIR__ . "/../helpers/supabase_request.php";

// HELPER: VALIDATE UUID
function isValidCurriculumUUID($value) {
    return is_string($value) &&
        preg_match(
            '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i',
            $value
        );
}

// HELPER: CHECK CIRCULAR PREREQUISITES
function wouldCreatePrerequisiteCycle($subjectId, $prerequisiteId) {

    // Retrieve all existing prerequisite relationships
    $result = supabaseRequest(
        "GET",
        "subject_prerequisites?select=subject_id,prerequisite_subject_id"
    );

    $relationships = $result["data"];

    // Build a graph of existing prerequisite relationships
    $graph = [];
    
    foreach ($relationships as $relationship) {
        $subject = $relationship["subject_id"];
        $prerequisite = $relationship["prerequisite_subject_id"];
        $graph[$subject][] = $prerequisite;
    }

    // Start checking from the proposed prerequisite
    $stack = [$prerequisiteId];
    $visited = [];

    while (!empty($stack)) {
        $current = array_pop($stack);
        // Reaching the original subject would create a cycle.
        if ($current === $subjectId) {
            return true;
        }
        if (isset($visited[$current])) {
            continue;
        }

        $visited[$current] = true;

        // Follow the existing prerequisite relationships.
        if (isset($graph[$current])) {
            foreach ($graph[$current] as $nextPrerequisite) {
                $stack[] = $nextPrerequisite;
            }
        }
    }
    return false;
}

// HELPER: CLEAN A CURRICULUM PROGRAM NAME
// Trims it and collapses repeated spaces, so "BS  Computer Engineering "
// and "BS Computer Engineering" are treated as the same program.
function readCurriculumProgram($value) {
    if (!is_string($value)) {
        return "";
    }
    return trim(preg_replace('/\s+/', ' ', $value));
}

// HELPER: FIND ONE PROGRAM CURRICULUM ENTRY
function findCurriculumEntry($entryId) {
    $result = supabaseRequest(
        "GET",
        "curriculum_subjects?select=id,subject_id,program,year_level,semester,alternative_group"
        . "&id=eq." . rawurlencode($entryId)
        . "&limit=1"
    );
    return $result["data"][0] ?? null;
}

// HELPER: VALIDATE YEAR LEVEL, SEMESTER AND ALTERNATIVE GROUP
// Returns [year_level, semester, alternative_group] or sends an error.
function readCurriculumTerm($input) {
    $yearLevel = filter_var(
        $input["year_level"] ?? null,
        FILTER_VALIDATE_INT,
        ["options" => ["min_range" => 1, "max_range" => 4]]
    );
    $semester = filter_var(
        $input["semester"] ?? null,
        FILTER_VALIDATE_INT,
        ["options" => ["min_range" => 1, "max_range" => 3]]
    );
    $group = $input["alternative_group"] ?? "";

    if ($yearLevel === false) {
        jsonResponse(false, "Year level must be 1st to 4th Year.", null, 400);
    }
    if ($semester === false) {
        jsonResponse(false, "Semester must be 1st Semester, 2nd Semester or Summer.", null, 400);
    }
    if ($group !== null && !is_string($group)) {
        jsonResponse(false, "Invalid alternative group.", null, 400);
    }

    $group = trim((string) $group);
    if (mb_strlen($group) > 100) {
        jsonResponse(false, "Alternative group must not exceed 100 characters.", null, 400);
    }

    return [$yearLevel, $semester, $group === "" ? null : $group];
}

// ==========================================
// STEP C5 HELPERS: SYSTEM-WIDE GRADES (VIEW ONLY)
// ==========================================

// The term the Faculty pages treat as current.
const SYSTEM_CURRENT_YEAR = "2026-2027";
const SYSTEM_CURRENT_SEMESTER = "1st Semester";

// Read every row of a list. Supabase returns at most 1000 rows per
// request, so ask page by page until nothing is left.
// The endpoint must already contain an order= so pages do not overlap.
function readAllSystemRows($endpoint) {
    $rows = [];
    $offset = 0;
    do {
        $result = supabaseRequest("GET", $endpoint . "&limit=1000&offset=" . $offset);
        $page = is_array($result["data"] ?? null) ? $result["data"] : [];
        $rows = array_merge($rows, $page);
        $offset += count($page);
    } while (count($page) > 0 && $offset < 200000);
    return $rows;
}

// All classes with their subject and Faculty name.
function readSystemClasses() {
    $classes = readAllSystemRows(
        "classes?select=id,subject_id,teacher_id,section,academic_year,semester,schedule,room,"
        . "subjects(subject_code,subject_name,units)"
        . "&order=id.asc"
    );

    $teacherIds = array_values(array_unique(array_filter(array_column($classes, "teacher_id"))));
    $names = [];
    if ($teacherIds) {
        $users = readAllSystemRows(
            "users?select=id,full_name&id=in." . rawurlencode("(" . implode(",", $teacherIds) . ")")
            . "&order=id.asc"
        );
        foreach ($users as $u) {
            $names[$u["id"]] = $u["full_name"];
        }
    }

    foreach ($classes as &$class) {
        $class["faculty_name"] = $names[$class["teacher_id"] ?? ""] ?? "—";
    }
    unset($class);

    return $classes;
}

// Every term that has classes, newest first, and the one to show.
function pickSystemTerm($classes, $year, $semester) {
    $order = ["1st Semester" => 1, "2nd Semester" => 2, "Summer" => 3];
    $terms = [];
    foreach ($classes as $c) {
        $key = ($c["academic_year"] ?? "") . "|" . ($c["semester"] ?? "");
        if (!isset($terms[$key])) {
            $terms[$key] = ["academic_year" => $c["academic_year"] ?? "", "semester" => $c["semester"] ?? "", "classes" => 0];
        }
        $terms[$key]["classes"]++;
    }
    $terms = array_values($terms);
    usort($terms, fn($a, $b) =>
        strcmp($b["academic_year"], $a["academic_year"])
        ?: (($order[$b["semester"]] ?? 9) <=> ($order[$a["semester"]] ?? 9)));

    $has = fn($y, $s) => count(array_filter($terms, fn($t) => $t["academic_year"] === $y && $t["semester"] === $s)) > 0;

    if (is_string($year) && is_string($semester) && $has($year, $semester)) {
        return [$year, $semester, $terms];
    }
    if ($has(SYSTEM_CURRENT_YEAR, SYSTEM_CURRENT_SEMESTER)) {
        return [SYSTEM_CURRENT_YEAR, SYSTEM_CURRENT_SEMESTER, $terms];
    }
    if ($terms) {
        return [$terms[0]["academic_year"], $terms[0]["semester"], $terms];
    }
    return [SYSTEM_CURRENT_YEAR, SYSTEM_CURRENT_SEMESTER, $terms];
}

// Students by id.
function readSystemStudents() {
    $students = [];
    foreach (readAllSystemRows(
        "students?select=id,student_number,first_name,middle_name,last_name,program,year_level&order=id.asc"
    ) as $s) {
        $students[$s["id"]] = $s;
    }
    return $students;
}

function systemStudentName($s) {
    $name = trim(implode(" ", array_filter([
        $s["first_name"] ?? "", $s["middle_name"] ?? "", $s["last_name"] ?? ""
    ], fn($v) => $v !== null && $v !== "")));
    return $name !== "" ? $name : "(no name)";
}

// Grade point for a percentage: the same scale as the Faculty class record.
function systemGradePoint($percent) {
    if ($percent === null) return null;
    $scale = [[97, 1.00], [94, 1.25], [91, 1.50], [88, 1.75], [85, 2.00], [82, 2.25], [79, 2.50], [76, 2.75], [75, 3.00]];
    foreach ($scale as [$min, $point]) {
        if ($percent >= $min) return $point;
    }
    return 5.00;
}

// Standing: the same rules as the Faculty class record.
function systemStanding($percent) {
    if ($percent === null) return "incomplete";
    if ($percent < 75) return "failed";
    if (systemGradePoint($percent) >= 3.00) return "risk";
    return "satisfactory";
}

// Each class's assessments and each enrolled student's scores and result.
function buildSystemClassRecords($classes) {
    $records = [];
    foreach ($classes as $class) {
        $records[$class["id"]] = ["assessments" => [], "rows" => [], "weights_ok" => false];
    }
    if (!$records) return $records;

    $classFilter = rawurlencode("(" . implode(",", array_keys($records)) . ")");

    $enrollments = readAllSystemRows(
        "enrollments?select=id,student_id,class_id,status"
        . "&class_id=in." . $classFilter
        . "&status=in.(enrolled,completed)"
        . "&order=id.asc"
    );
    $assessments = readAllSystemRows(
        "class_assessments?select=id,class_id,assessment_name,category,weight,created_at"
        . "&class_id=in." . $classFilter
        . "&order=created_at.asc,id.asc"
    );
    $grades = readAllSystemRows(
        "grades?select=id,enrollment_id,assessment_id,score,enrollments!inner(class_id)"
        . "&enrollments.class_id=in." . $classFilter
        . "&order=id.asc"
    );

    $scoreOf = [];
    foreach ($grades as $g) {
        if (!empty($g["enrollment_id"]) && !empty($g["assessment_id"])) {
            $scoreOf[$g["enrollment_id"]][$g["assessment_id"]] = $g["score"];
        }
    }

    foreach ($assessments as $a) {
        if (!isset($records[$a["class_id"]])) continue;
        $records[$a["class_id"]]["assessments"][] = [
            "id" => $a["id"],
            "name" => $a["assessment_name"],
            "category" => $a["category"] ?? null,
            "weight" => (float) $a["weight"]
        ];
    }

    foreach ($records as $classId => &$record) {
        $total = array_sum(array_column($record["assessments"], "weight"));
        $record["weights_ok"] = $record["assessments"] && round($total, 1) == 100;
    }
    unset($record);

    foreach ($enrollments as $e) {
        $classId = $e["class_id"];
        if (!isset($records[$classId])) continue;
        $record = $records[$classId];

        $scores = [];
        $complete = $record["weights_ok"];
        $weighted = 0.0;
        foreach ($record["assessments"] as $a) {
            $score = $scoreOf[$e["id"]][$a["id"]] ?? null;
            $scores[] = $score === null ? null : (float) $score;
            if ($score === null || !is_numeric($score) || $score < 0 || $score > 100 || $a["weight"] < 0) {
                $complete = false;
                continue;
            }
            $weighted += $a["weight"] * (float) $score / 100;
        }

        $percent = $complete ? round($weighted, 1) : null;
        $records[$classId]["rows"][] = [
            "enrollment_id" => $e["id"],
            "student_id" => $e["student_id"],
            "status" => $e["status"],
            "scores" => $scores,
            "percent" => $percent,
            "grade_point" => systemGradePoint($percent),
            "standing" => systemStanding($percent)
        ];
    }

    return $records;
}

// HELPER: VALIDATE CSRF TOKEN
function validateCurriculumCSRF() {
    $csrfToken = $_SERVER["HTTP_X_CSRF_TOKEN"] ?? "";
    if (
        empty($_SESSION["csrf_token"]) ||
        !hash_equals($_SESSION["csrf_token"], $csrfToken)
    ) {
        jsonResponse(
            false,
            "Invalid or missing CSRF token.",
            null,
            403
        );
    }
}

// REQUEST METHOD
if (!in_array($_SERVER["REQUEST_METHOD"], ["GET", "POST"], true)) {
    jsonResponse(
        false,
        "Method not allowed.",
        null,
        405
    );
}

// READ REQUEST BODY AND ACTION
$input = [];

if ($_SERVER["REQUEST_METHOD"] === "POST") {
    $input = json_decode(file_get_contents("php://input"), true);
    if (!is_array($input)) {
        jsonResponse(
            false,
            "Invalid request data.",
            null,
            400
        );
    }
    $action = $input["action"] ?? "";
} 
else {
    $action = $_GET["action"] ?? "";
}

if (!is_string($action) || $action === "") {
    jsonResponse(
        false,
        "Missing action.",
        null,
        400
    );
}

// VERIFY CSRF TOKEN
// Required for POST requests only
if ($_SERVER["REQUEST_METHOD"] === "POST") {
    validateCurriculumCSRF();
}

// CURRICULUM ACTIONS
try {
    // GET SUBJECTS
    if ($action === "get-subjects") {
        requireRole([
            "super_admin",
            "admin",
            "teacher",
            "student"
        ]);
        $result = supabaseRequest(
            "GET",
            "subjects?select=id,subject_code,subject_name,description,units,created_at&order=subject_code.asc"
        );
        jsonResponse(
            true,
            "Subjects retrieved successfully.",
            $result["data"]
        );
    }

    // GET STUDENT ENROLLMENTS
    if ($action === "get-student-enrollments") {
        $user = requireRole(["student"]);
        // Retrieve the authenticated student's profile.
        $studentResult = supabaseRequest(
            "GET",
            "students?select=id&user_id=eq."
            . rawurlencode($user["id"])
            . "&limit=1"
        );
        if (empty($studentResult["data"])) {
            jsonResponse(
                false,
                "Student profile not found.",
                null
            );
        }

        $studentId = $studentResult["data"][0]["id"];

        // Retrieve the student's active enrollments and related subjects.
        $scope = $_GET["scope"] ?? "active";

        $statusFilter = ($scope === "academic-record")
            ? "&status=in.(enrolled,completed)"
            : "&status=eq.enrolled";

        $result = supabaseRequest(
            "GET",
            "enrollments?select="
            . "id,student_id,class_id,status,enrollment_date,"
            . "classes(id,section,academic_year,semester,schedule,room,"
            . "subjects(id,subject_code,subject_name,units))"
            . "&student_id=eq." . rawurlencode($studentId)
            . $statusFilter
        );
        jsonResponse(
            true,
            "Student enrollments retrieved successfully.",
            $result["data"]
        );
    }

    // GET STUDENT GRADES
    if ($action === "get-student-grades") {
        $user = requireRole(["student"]);

        // Retrieve the authenticated student's profile.
        $studentResult = supabaseRequest(
            "GET",
            "students?select=id&user_id=eq."
            . rawurlencode($user["id"])
            . "&limit=1"
        );
        if (empty($studentResult["data"])) {
            jsonResponse(
                false,
                "Student profile not found.",
                null,
                404
            );
        }

        $studentId = $studentResult["data"][0]["id"];

        // Retrieve grades belonging only to this student's enrollments.
        $result = supabaseRequest(
            "GET",
            "grades?select="
            . "id,enrollment_id,assessment_id,assessment_name,assessment_type,"
            . "score,maximum_score,remarks,graded_by,graded_at,"
            . "enrollments!inner("
            . "id,student_id,class_id,"
            . "classes("
            . "id,section,academic_year,semester,"
            . "subjects(id,subject_code,subject_name,units)"
            . ")"
            . ")"
            . "&enrollments.student_id=eq."
            . rawurlencode($studentId)
            . "&order=graded_at.desc"
        );
        jsonResponse(
            true,
            "Student grades retrieved successfully.",
            $result["data"]
        );
    }

    // CREATE SUBJECT
    if ($action === "create-subject") {
        requireRole(["super_admin", "admin"]);
        $subjectCode = $input["subject_code"] ?? "";
        $subjectName = $input["subject_name"] ?? "";
        $description = $input["description"] ?? "";
        $units = $input["units"] ?? 3;

        // Validate input data types.
        if (
            !is_string($subjectCode) ||
            !is_string($subjectName) ||
            !is_string($description)
        ) {
            jsonResponse(
            false,
            "Subject code, subject name, and description must be text.",
            null,
            400
            );
        }

        // Remove unnecessary whitespace.
        $subjectCode = trim($subjectCode);
        $subjectName = trim($subjectName);
        $description = trim($description);

        if ($subjectCode === "" || $subjectName === "") {
            jsonResponse(
                false,
                "Subject code and subject name are required.",
                null,
                400
            );
        }

        if (
            !is_numeric($units) ||
            !is_finite((float) $units) ||
            (float) $units <= 0
        ) {
            jsonResponse(
                false,
                "Units must be a finite number greater than zero.",
                null,
                400
            );
        }  

        if (strlen($subjectCode) > 50 || strlen($subjectName) > 255) {
            jsonResponse(
                false,
                "Subject code or subject name is too long.",
                null,
                400
            );
        }

        // Check whether the subject code already exists.
        $existingSubject = supabaseRequest(
            "GET",
            "subjects?select=id&subject_code=eq." .
            urlencode($subjectCode)
        );

        if (!empty($existingSubject["data"])) {
            jsonResponse(
                false,
                "This subject code already exists.",
                null,
                409
            );
        }

        // Create the subject and return the inserted record.
        $result = supabaseRequest(
            "POST",
            "subjects", [
                "subject_code" => $subjectCode,
                "subject_name" => $subjectName,
                "description" => $description !== "" ? $description : null,
                "units" => $units
            ], "return=representation"
            
        );

        jsonResponse(
            true,
            "Subject created successfully.",
            $result["data"]
        );
    }

    // UPDATE SUBJECT
    if ($action === "update-subject") {
        requireRole(["super_admin", "admin"]);
        $subjectId = $input["id"] ?? "";
        
        $subjectCode = $input["subject_code"] ?? "";
        $subjectName = $input["subject_name"] ?? "";
        $description = $input["description"] ?? "";
        $units = $input["units"] ?? 3;

        // Validate input data types.
        if (
            !is_string($subjectCode) ||
            !is_string($subjectName) ||
            !is_string($description)
        ) {
            jsonResponse(
                false,
                "Subject code, subject name, and description must be text.",
                null,
                400
            );
        }

        // Remove unnecessary whitespace.
        $subjectCode = trim($subjectCode);
        $subjectName = trim($subjectName);
        $description = trim($description);
        $units = $input["units"] ?? null;

        if (!isValidCurriculumUUID($subjectId)) {
            jsonResponse(
                false,
                "Invalid subject ID.",
                null,
                400
            );
        }

        if ($subjectCode === "" || $subjectName === "") {
            jsonResponse(
                false,
                "Subject code and subject name are required.",
                null,
                400
            );
        }

        if (
            !is_numeric($units) ||
            !is_finite((float) $units) ||
            (float) $units <= 0
        ) {
            jsonResponse(
                false,
                "Units must be a finite number greater than zero.",
                null,
                400
            );
        }

        if (strlen($subjectCode) > 50 || strlen($subjectName) > 255) {
            jsonResponse(
                false,
                "Subject code or subject name is too long.",
                null,
                400
            );
        }
        
        $result = supabaseRequest(
            "PATCH",
            "subjects?id=eq." . urlencode($subjectId), 
            [
                "subject_code" => $subjectCode,
                "subject_name" => $subjectName,
                "description" => $description !== "" ? $description : null,
                "units" => $units
            ], 
            "return=representation"
            
        );

        // Check whether a subject was actually updated.
        if (empty($result["data"])) {
            jsonResponse(
                false,
                "Subject not found.",
                null,
                404
            );
        }

        jsonResponse(
            true,
            "Subject updated successfully.",
            $result["data"]
        );
    }

    // DELETE SUBJECT
    if ($action === "delete-subject") {
        requireRole(["super_admin", "admin"]);
        $subjectId = $input["id"] ?? "";

        if (!isValidCurriculumUUID($subjectId)) {
            jsonResponse(
                false,
                "Invalid subject ID.",
                null,
                400
            );
        }

        $result = supabaseRequest(
            "DELETE",
            "subjects?id=eq." . urlencode($subjectId),
            null,
            "return=representation"
        
        );

        // Check whether a subject was actually deleted.
        if (empty($result["data"])) {
            jsonResponse(
                false,
                "Subject not found.",
                null,
                404
            );
        }

        jsonResponse(
            true,
            "Subject deleted successfully.",
            $result["data"]
        );
    }

    // GET PREREQUISITES
    if ($action === "get-prerequisites") {
        requireRole([
            "super_admin",
            "admin",
            "teacher",
            "student"
        ]);

        $result = supabaseRequest(
            "GET",
            "subject_prerequisites?select=id,subject_id,prerequisite_subject_id,created_at&order=created_at.asc"
        );
        jsonResponse(
            true,
            "Subject prerequisites retrieved successfully.",
            $result["data"]
        );
    }

    // ADD PREREQUISITE
    if ($action === "add-prerequisite") {
        requireRole(["super_admin", "admin"]);
        $subjectId = $input["subject_id"] ?? "";
        $prerequisiteId = $input["prerequisite_subject_id"] ?? "";

        if (
            !isValidCurriculumUUID($subjectId) ||
            !isValidCurriculumUUID($prerequisiteId)
        ) {
            jsonResponse(
                false,
                "Invalid subject ID or prerequisite subject ID.",
                null,
                400
            );
        }

        if ($subjectId === $prerequisiteId) {
            jsonResponse(
                false,
                "A subject cannot be its own prerequisite.",
                null,
                400
            );
        }

        // Verify that both subjects exist.
        $subjectCheck = supabaseRequest(
            "GET",
            "subjects?select=id&id=in.(" .urlencode($subjectId) . "," .urlencode($prerequisiteId) . ")"
        );

        if (count($subjectCheck["data"]) !== 2) {
            jsonResponse(
                false,
                "The subject or prerequisite subject does not exist.",
                null,
                404
            );
        }

        // Check whether this prerequisite relationship already exists
        $existingPrerequisite = supabaseRequest(
            "GET",
            "subject_prerequisites?select=id&subject_id=eq." .urlencode($subjectId) ."&prerequisite_subject_id=eq." .urlencode($prerequisiteId)
        );

        if (!empty($existingPrerequisite["data"])) {
            jsonResponse(
                false,
                "This prerequisite relationship already exists.",
                null,
                409
            );
        }

        // Prevent circular prerequisite relationships.
        if (wouldCreatePrerequisiteCycle($subjectId, $prerequisiteId)) {
            jsonResponse(
                false,
                "This prerequisite would create a circular prerequisite relationship.",
                null,
                400
            );
        }

        $result = supabaseRequest(
            "POST",
            "subject_prerequisites",
            [
                "subject_id" => $subjectId,
                "prerequisite_subject_id" => $prerequisiteId
            ]
        );
        jsonResponse(
            true,
            "Subject prerequisite added successfully."
        );
    }

    // DELETE PREREQUISITE
    if ($action === "delete-prerequisite") {
        requireRole(["super_admin", "admin"]);
        $prerequisiteId = $input["id"] ?? "";
        if (!isValidCurriculumUUID($prerequisiteId)) {
            jsonResponse(
                false,
                "Invalid prerequisite ID.",
                null,
                400
            );
        }

        $result = supabaseRequest(
            "DELETE",
            "subject_prerequisites?id=eq." . urlencode($prerequisiteId),
            null,
            "return=representation"
        );

        if (empty($result["data"])) {
            jsonResponse(
                false,
                "Prerequisite relationship not found.",
                null,
                404
            );
        }

        jsonResponse(
            true,
            "Subject prerequisite deleted successfully.",
            $result["data"]
        );
    }

    // ==========================================
    // PROGRAM CURRICULUM MANAGEMENT
    // SUPER ADMIN AND ADMIN
    // These edit the curriculum_subjects and curriculum_prerequisites
    // tables, which students see on their Curriculum progress page.
    // ==========================================

    // LIST PROGRAMS (from the curriculum and from student records)
    if ($action === "get-curriculum-programs") {
        requireRole(["super_admin", "admin"]);

        $programs = [];

        $curriculumRows = supabaseRequest("GET", "curriculum_subjects?select=program");
        foreach ($curriculumRows["data"] ?? [] as $row) {
            $name = (string) ($row["program"] ?? "");
            if ($name === "") continue;
            if (!isset($programs[$name])) {
                $programs[$name] = ["program" => $name, "subjects" => 0, "students" => 0];
            }
            $programs[$name]["subjects"]++;
        }

        $studentRows = supabaseRequest("GET", "students?select=program");
        foreach ($studentRows["data"] ?? [] as $row) {
            $name = (string) ($row["program"] ?? "");
            if ($name === "") continue;
            if (!isset($programs[$name])) {
                $programs[$name] = ["program" => $name, "subjects" => 0, "students" => 0];
            }
            $programs[$name]["students"]++;
        }

        ksort($programs);

        jsonResponse(
            true,
            "Programs retrieved successfully.",
            array_values($programs)
        );
    }

    // GET ONE PROGRAM'S CURRICULUM AND ITS PREREQUISITES
    if ($action === "get-program-curriculum") {
        requireRole(["super_admin", "admin"]);

        $program = readCurriculumProgram($input["program"] ?? "");
        if ($program === "" || mb_strlen($program) > 150) {
            jsonResponse(false, "Choose a valid program.", null, 400);
        }

        $entryResult = supabaseRequest(
            "GET",
            "curriculum_subjects?select=id,subject_id,program,year_level,semester,alternative_group,"
            . "subjects(id,subject_code,subject_name,units)"
            . "&program=eq." . rawurlencode($program)
            . "&order=year_level.asc,semester.asc"
        );
        $entries = $entryResult["data"] ?? [];

        $prerequisites = [];
        $entryIds = array_column($entries, "id");
        if (!empty($entryIds)) {
            $prerequisiteResult = supabaseRequest(
                "GET",
                "curriculum_prerequisites?select=id,curriculum_subject_id,prerequisite_subject_id"
                . "&curriculum_subject_id=in.(" . implode(",", $entryIds) . ")"
            );
            $prerequisites = $prerequisiteResult["data"] ?? [];
        }

        jsonResponse(
            true,
            "Program curriculum retrieved successfully.",
            [
                "program" => $program,
                "entries" => $entries,
                "prerequisites" => $prerequisites
            ]
        );
    }

    // ADD A SUBJECT TO A PROGRAM'S CURRICULUM
    if ($action === "add-curriculum-subject") {
        requireRole(["super_admin", "admin"]);

        $program = readCurriculumProgram($input["program"] ?? "");
        $subjectId = $input["subject_id"] ?? "";

        if ($program === "" || mb_strlen($program) > 150) {
            jsonResponse(false, "Enter a valid program name (up to 150 characters).", null, 400);
        }
        if (!isValidCurriculumUUID($subjectId)) {
            jsonResponse(false, "Choose a subject.", null, 400);
        }

        [$yearLevel, $semester, $group] = readCurriculumTerm($input);

        $subjectResult = supabaseRequest(
            "GET",
            "subjects?select=id,subject_code&id=eq." . rawurlencode($subjectId) . "&limit=1"
        );
        if (empty($subjectResult["data"])) {
            jsonResponse(false, "Subject not found.", null, 404);
        }
        $subjectCode = $subjectResult["data"][0]["subject_code"];

        $existing = supabaseRequest(
            "GET",
            "curriculum_subjects?select=id"
            . "&program=eq." . rawurlencode($program)
            . "&subject_id=eq." . rawurlencode($subjectId)
            . "&limit=1"
        );
        if (!empty($existing["data"])) {
            jsonResponse(false, $subjectCode . " is already in the " . $program . " curriculum.", null, 409);
        }

        $result = supabaseRequest(
            "POST",
            "curriculum_subjects",
            [
                "program" => $program,
                "subject_id" => $subjectId,
                "year_level" => $yearLevel,
                "semester" => $semester,
                "alternative_group" => $group
            ],
            "return=representation"
        );

        jsonResponse(
            true,
            $subjectCode . " was added to the " . $program . " curriculum.",
            $result["data"][0] ?? null,
            201
        );
    }

    // CHANGE A CURRICULUM SUBJECT'S YEAR LEVEL, SEMESTER OR GROUP
    if ($action === "update-curriculum-subject") {
        requireRole(["super_admin", "admin"]);

        $entryId = $input["id"] ?? "";
        if (!isValidCurriculumUUID($entryId)) {
            jsonResponse(false, "Invalid curriculum entry.", null, 400);
        }

        [$yearLevel, $semester, $group] = readCurriculumTerm($input);

        if (!findCurriculumEntry($entryId)) {
            jsonResponse(false, "Curriculum entry not found.", null, 404);
        }

        $result = supabaseRequest(
            "PATCH",
            "curriculum_subjects?id=eq." . rawurlencode($entryId),
            [
                "year_level" => $yearLevel,
                "semester" => $semester,
                "alternative_group" => $group
            ],
            "return=representation"
        );

        jsonResponse(true, "Curriculum subject updated.", $result["data"][0] ?? null);
    }

    // REMOVE A SUBJECT FROM A PROGRAM'S CURRICULUM
    if ($action === "remove-curriculum-subject") {
        requireRole(["super_admin", "admin"]);

        $entryId = $input["id"] ?? "";
        if (!isValidCurriculumUUID($entryId)) {
            jsonResponse(false, "Invalid curriculum entry.", null, 400);
        }

        $entry = findCurriculumEntry($entryId);
        if (!$entry) {
            jsonResponse(false, "Curriculum entry not found.", null, 404);
        }

        // Do not remove a subject that other subjects in this program still require.
        $programResult = supabaseRequest(
            "GET",
            "curriculum_subjects?select=id,subjects(subject_code)"
            . "&program=eq." . rawurlencode($entry["program"])
        );
        $codeByEntry = [];
        foreach ($programResult["data"] ?? [] as $row) {
            $codeByEntry[$row["id"]] = $row["subjects"]["subject_code"] ?? "another subject";
        }

        if (!empty($codeByEntry)) {
            $dependents = supabaseRequest(
                "GET",
                "curriculum_prerequisites?select=curriculum_subject_id"
                . "&prerequisite_subject_id=eq." . rawurlencode($entry["subject_id"])
                . "&curriculum_subject_id=in.(" . implode(",", array_keys($codeByEntry)) . ")"
            );

            if (!empty($dependents["data"])) {
                $codes = [];
                foreach ($dependents["data"] as $row) {
                    $codes[] = $codeByEntry[$row["curriculum_subject_id"]] ?? "another subject";
                }
                $codes = array_values(array_unique($codes));
                sort($codes);
                jsonResponse(
                    false,
                    "This subject is a prerequisite of " . implode(", ", $codes)
                    . " in this curriculum. Remove those prerequisites first.",
                    null,
                    409
                );
            }
        }

        // Its own prerequisite links are removed automatically (ON DELETE CASCADE).
        supabaseRequest(
            "DELETE",
            "curriculum_subjects?id=eq." . rawurlencode($entryId),
            null,
            "return=representation"
        );

        jsonResponse(true, "Subject removed from the curriculum.");
    }

    // ADD A PREREQUISITE TO A CURRICULUM SUBJECT
    if ($action === "add-curriculum-prerequisite") {
        requireRole(["super_admin", "admin"]);

        $entryId = $input["curriculum_subject_id"] ?? "";
        $prerequisiteId = $input["prerequisite_subject_id"] ?? "";

        if (!isValidCurriculumUUID($entryId) || !isValidCurriculumUUID($prerequisiteId)) {
            jsonResponse(false, "Choose a subject and its prerequisite.", null, 400);
        }

        $entry = findCurriculumEntry($entryId);
        if (!$entry) {
            jsonResponse(false, "Curriculum entry not found.", null, 404);
        }
        if ($entry["subject_id"] === $prerequisiteId) {
            jsonResponse(false, "A subject cannot be its own prerequisite.", null, 400);
        }

        // The prerequisite must be part of the same program's curriculum.
        $programResult = supabaseRequest(
            "GET",
            "curriculum_subjects?select=id,subject_id"
            . "&program=eq." . rawurlencode($entry["program"])
        );
        $subjectByEntry = [];
        foreach ($programResult["data"] ?? [] as $row) {
            $subjectByEntry[$row["id"]] = $row["subject_id"];
        }
        if (!in_array($prerequisiteId, $subjectByEntry, true)) {
            jsonResponse(false, "The prerequisite must also be part of the " . $entry["program"] . " curriculum.", null, 400);
        }

        // Existing prerequisite links in this program.
        $linkResult = supabaseRequest(
            "GET",
            "curriculum_prerequisites?select=curriculum_subject_id,prerequisite_subject_id"
            . "&curriculum_subject_id=in.(" . implode(",", array_keys($subjectByEntry)) . ")"
        );

        $graph = [];
        foreach ($linkResult["data"] ?? [] as $link) {
            if ($link["curriculum_subject_id"] === $entryId && $link["prerequisite_subject_id"] === $prerequisiteId) {
                jsonResponse(false, "This prerequisite is already set.", null, 409);
            }
            $subject = $subjectByEntry[$link["curriculum_subject_id"]] ?? null;
            if ($subject) {
                $graph[$subject][] = $link["prerequisite_subject_id"];
            }
        }

        // Adding "subject requires prerequisite" must not create a loop.
        $stack = [$prerequisiteId];
        $visited = [];
        while (!empty($stack)) {
            $current = array_pop($stack);
            if ($current === $entry["subject_id"]) {
                jsonResponse(false, "This would create a circular prerequisite (each subject would require the other).", null, 400);
            }
            if (isset($visited[$current])) continue;
            $visited[$current] = true;
            foreach ($graph[$current] ?? [] as $next) {
                $stack[] = $next;
            }
        }

        $result = supabaseRequest(
            "POST",
            "curriculum_prerequisites",
            [
                "curriculum_subject_id" => $entryId,
                "prerequisite_subject_id" => $prerequisiteId
            ],
            "return=representation"
        );

        jsonResponse(true, "Prerequisite added.", $result["data"][0] ?? null, 201);
    }

    // REMOVE A PREREQUISITE FROM A CURRICULUM SUBJECT
    if ($action === "remove-curriculum-prerequisite") {
        requireRole(["super_admin", "admin"]);

        $linkId = $input["id"] ?? "";
        if (!isValidCurriculumUUID($linkId)) {
            jsonResponse(false, "Invalid prerequisite.", null, 400);
        }

        $result = supabaseRequest(
            "DELETE",
            "curriculum_prerequisites?id=eq." . rawurlencode($linkId),
            null,
            "return=representation"
        );

        if (empty($result["data"])) {
            jsonResponse(false, "Prerequisite not found.", null, 404);
        }

        jsonResponse(true, "Prerequisite removed.");
    }

    // ==========================================
    // STEP C5: SYSTEM-WIDE GRADES AND APPOINTMENTS (VIEW ONLY)
    // Admin and Super Admin. Nothing here changes any record.
    // ==========================================

    // ALL GRADES FOR ONE TERM: per class and per student
    if ($action === "get-system-grades") {
        requireRole(["super_admin", "admin"]);

        $allClasses = readSystemClasses();
        [$year, $semester, $terms] = pickSystemTerm(
            $allClasses,
            $input["academic_year"] ?? "",
            $input["semester"] ?? ""
        );

        $classes = array_values(array_filter(
            $allClasses,
            fn($c) => ($c["academic_year"] ?? "") === $year && ($c["semester"] ?? "") === $semester
        ));

        $records = buildSystemClassRecords($classes);
        $students = readSystemStudents();

        // One row per class.
        $classRows = [];
        foreach ($classes as $class) {
            $rows = $records[$class["id"]]["rows"] ?? [];
            $percents = array_values(array_filter(array_column($rows, "percent"), fn($p) => $p !== null));
            $classRows[] = [
                "id" => $class["id"],
                "subject_code" => $class["subjects"]["subject_code"] ?? "",
                "subject_name" => $class["subjects"]["subject_name"] ?? "",
                "section" => $class["section"] ?? "",
                "teacher_id" => $class["teacher_id"] ?? null,
                "faculty_name" => $class["faculty_name"],
                "enrolled" => count($rows),
                "complete" => count($percents),
                "average" => $percents ? round(array_sum($percents) / count($percents), 1) : null,
                "attention" => count(array_filter($rows, fn($r) => in_array($r["standing"], ["risk", "failed"], true))),
                "weights_ok" => $records[$class["id"]]["weights_ok"] ?? false
            ];
        }

        // One row per student, with each subject's result.
        $studentRows = [];
        foreach ($classes as $class) {
            foreach ($records[$class["id"]]["rows"] ?? [] as $row) {
                $sid = $row["student_id"];
                if (!isset($studentRows[$sid])) {
                    $s = $students[$sid] ?? [];
                    $studentRows[$sid] = [
                        "student_id" => $sid,
                        "student_number" => $s["student_number"] ?? null,
                        "name" => systemStudentName($s),
                        "program" => $s["program"] ?? null,
                        "year_level" => $s["year_level"] ?? null,
                        "subjects" => []
                    ];
                }
                $studentRows[$sid]["subjects"][] = [
                    "class_id" => $class["id"],
                    "subject_code" => $class["subjects"]["subject_code"] ?? "",
                    "subject_name" => $class["subjects"]["subject_name"] ?? "",
                    "units" => $class["subjects"]["units"] ?? null,
                    "section" => $class["section"] ?? "",
                    "faculty_name" => $class["faculty_name"],
                    "percent" => $row["percent"],
                    "grade_point" => $row["grade_point"],
                    "standing" => $row["standing"]
                ];
            }
        }

        jsonResponse(true, "System-wide grades retrieved successfully.", [
            "terms" => $terms,
            "academic_year" => $year,
            "semester" => $semester,
            "classes" => $classRows,
            "students" => array_values($studentRows)
        ]);
    }

    // ONE CLASS RECORD (view only)
    if ($action === "get-system-class-record") {
        requireRole(["super_admin", "admin"]);

        $classId = $input["class_id"] ?? "";
        if (!isValidCurriculumUUID($classId)) {
            jsonResponse(false, "Invalid class ID.", null, 400);
        }

        $class = array_values(array_filter(readSystemClasses(), fn($c) => $c["id"] === $classId));
        if (!$class) {
            jsonResponse(false, "Class not found.", null, 404);
        }
        $class = $class[0];

        $record = buildSystemClassRecords([$class])[$classId];
        $students = readSystemStudents();

        $rows = [];
        foreach ($record["rows"] as $row) {
            $s = $students[$row["student_id"]] ?? [];
            $rows[] = $row + [
                "student_number" => $s["student_number"] ?? null,
                "name" => systemStudentName($s),
                "last_name" => $s["last_name"] ?? ""
            ];
        }
        usort($rows, fn($a, $b) => strcmp(strtolower($a["last_name"]), strtolower($b["last_name"])) ?: strcmp($a["name"], $b["name"]));

        jsonResponse(true, "Class record retrieved successfully.", [
            "class" => [
                "id" => $class["id"],
                "subject_code" => $class["subjects"]["subject_code"] ?? "",
                "subject_name" => $class["subjects"]["subject_name"] ?? "",
                "section" => $class["section"] ?? "",
                "academic_year" => $class["academic_year"] ?? "",
                "semester" => $class["semester"] ?? "",
                "schedule" => $class["schedule"] ?? null,
                "room" => $class["room"] ?? null,
                "faculty_name" => $class["faculty_name"]
            ],
            "assessments" => $record["assessments"],
            "weights_ok" => $record["weights_ok"],
            "rows" => $rows
        ]);
    }

    // ALL ADVISING APPOINTMENTS (view only)
    if ($action === "get-system-appointments") {
        requireRole(["super_admin", "admin"]);

        $result = supabaseRequest("POST", "rpc/get_managed_appointments", (object) []);
        $appointments = $result["data"];

        jsonResponse(
            true,
            "Appointments retrieved successfully.",
            is_array($appointments) ? $appointments : []
        );
    }

    // GET FACULTY ASSIGNED CLASSES
    if ($action === "get-faculty-classes") {
        // Only authenticated faculty members can retrieve their classes.
        $user = requireFacultyAccess();
        $scope = $_GET["scope"] ?? "current";

        if (!in_array($scope, ["current", "historical"], true)) {
            jsonResponse(
                false,
                "Invalid class scope.",
                null,
                400
            );
        }

        $periodFilter = "";

        if ($scope === "current") {
            $periodFilter =
            "&academic_year=eq.2026-2027"
            . "&semester=eq."
            . rawurlencode("1st Semester");
        } 
        else {
            $periodFilter =
                "&or=(academic_year.lt.2026-2027,"
                . "and(academic_year.eq.2026-2027,"
                . "semester.eq." . rawurlencode("Summer") . "))";
                $periodFilter = "&academic_year=lt.2026-2027";
        }

        // Retrieve classes assigned to the authenticated faculty member.
        $result = supabaseRequest(
            "GET",
            "classes?select="
                . "id,subject_id,teacher_id,section,academic_year,"
                . "semester,schedule,room,created_at,"
                . "subjects(id,subject_code,subject_name,units)"
                . "&teacher_id=eq."
                . rawurlencode($user["id"])
                . "&order=created_at.desc"
                . $periodFilter
        );
            
        $classes = $result["data"] ?? [];
        if ($scope === "historical") {
            $statisticsResult = supabaseRequest(
                "POST",
                "rpc/get_historical_class_statistics",
                [
                    "p_teacher_id" => $user["id"]
                ]
            );

            $statisticsByClass = [];
            foreach ($statisticsResult["data"] ?? [] as $statistics) {
                $statisticsByClass[$statistics["class_id"]] = $statistics;
            }  

            foreach ($classes as &$classRecord) {
                $classRecord["statistics"] =
                    $statisticsByClass[$classRecord["id"]] ?? [
                        "student_count" => 0,
                        "average_percentage" => null,
                        "attention_count" => 0
                    ];
            }
            unset($classRecord);
        }
        jsonResponse(
            true,
            "Faculty classes retrieved successfully.",
            $classes
        );
    }

    // GET ENROLLED STUDENTS IN A FACULTY CLASS
    if ($action === "get-class-enrollments") {
        // Only authenticated faculty members can access this action.
        $user = requireFacultyAccess();
        $classId = $input["class_id"] ?? "";

        if (!isValidCurriculumUUID($classId)) {
            jsonResponse(
                false,
                "Invalid class ID.",
                null,
                400
            );
        }

        // Verify that this class belongs to the authenticated faculty member.
        $classResult = supabaseRequest(
            "GET",
            "classes?select=id"
            . "&id=eq." . rawurlencode($classId)
            . "&teacher_id=eq." . rawurlencode($user["id"])
            . "&limit=1"
        );

        if (empty($classResult["data"])) {
            jsonResponse(
                false,
                "Class not found or you are not authorized to access it.",
                null,
                403
            );
        }

        // Retrieve enrolled students and their enrollment information.
        $result = supabaseRequest(
            "GET",
            "enrollments?select="
            . "id,student_id,class_id,status,enrollment_date,"
            . "students(id,student_number,first_name,middle_name,last_name,"
            . "year_level,program)"
            . "&class_id=eq." . rawurlencode($classId)
            . "&status=eq.enrolled"
            . "&order=enrollment_date.asc"
        );

        jsonResponse(
            true,
            "Class enrollments retrieved successfully.",
            $result["data"]
        );
    }

    // UPDATE INTERVENTION STATUS OR OUTCOME
    if (
        $action === "update-intervention-status" ||
        $action === "update-intervention-outcome"
    ) {

        $user = requireFacultyAccess();
        $interventionId = $input["intervention_id"] ?? "";

        // Validate intervention ID.
        if (!isValidCurriculumUUID($interventionId)) {
            jsonResponse(
                false,
                "Invalid intervention ID.",
                null,
                400
            );
        }

        // Verify that the intervention belongs to the faculty member.
        $interventionResult = supabaseRequest(
            "GET",
            "interventions?select=id,status"
            . "&id=eq." . rawurlencode($interventionId)
            . "&created_by=eq." . rawurlencode($user["id"])
            . "&limit=1"
        );

        if (empty($interventionResult["data"])) {
            jsonResponse(
                false,
                "Support plan not found or access denied.",
                null,
                403
            );
        }

        $updates = [];
        // Update intervention status.
        if ($action === "update-intervention-status") {
            $status = $input["status"] ?? "";
            // Map frontend statuses to database statuses.
            $statusMap = [
                "planned" => "open",
                "in-progress" => "in_progress",
                "completed" => "resolved"
            ];
            if (
                !is_string($status) ||
                !isset($statusMap[$status])
            ) {
                jsonResponse(
                    false,
                    "Invalid support plan status.",
                    null,
                    400
                );
            }
            $updates["status"] = $statusMap[$status];
            $message = "Support plan status updated successfully.";
        }

        // Update intervention outcome.
        if ($action === "update-intervention-outcome") {
            $outcome = $input["outcome"] ?? "";
            if (!is_string($outcome)) {
                jsonResponse(
                    false,
                    "Invalid intervention outcome.",
                    null,
                    400
                );
            }

            $outcome = trim($outcome);
            if (
                strlen($outcome) < 5 ||
                strlen($outcome) > 500
            ) {
                jsonResponse(
                    false,
                    "Outcome must contain 5 to 500 characters.",
                    null,
                    400
                );
            }
            $updates["outcome"] = $outcome;
            $message = "Support plan outcome saved successfully.";
        }

        // Save changes to Supabase.
        $result = supabaseRequest(
            "PATCH",
            "interventions?id=eq."
            . rawurlencode($interventionId)
            . "&created_by=eq."
            . rawurlencode($user["id"]),
            $updates
        );
        jsonResponse(
            true,
            $message,
            $result["data"]
        );
    }

    // CREATE ACADEMIC SUPPORT PLAN
    if ($action === "create-intervention") {
        $user = requireFacultyAccess();
        // Retrieve submitted information.
        $studentId = $input["student_id"] ?? "";
        $classId = $input["class_id"] ?? "";
        $title = trim($input["title"] ?? "");
        $description = trim($input["description"] ?? "");
        $dueDate = trim($input["due_date"] ?? "");

        // Validate student and class IDs.
        if (
            !isValidCurriculumUUID($studentId) ||
            !isValidCurriculumUUID($classId)
        ) {
            jsonResponse(
                false,
                "Invalid student or class ID.",
                null,
                400
            );
        }

        // Validate the support plan title.
        if ($title === "" || strlen($title) > 100) {
            jsonResponse(
                false,
                "Enter a valid support plan title.",
                null,
                400
            );
        }

        // Validate the recommended action.
        if (
            strlen($description) < 10 ||
            strlen($description) > 2000
        ) {
            jsonResponse(
                false,
                "Recommended action must contain 10 to 2000 characters.",
                null,
                400
            );
        }  

        // Validate the follow-up date.
        $date = DateTime::createFromFormat("!Y-m-d", $dueDate);

        if (!$date || $date->format("Y-m-d") !== $dueDate) {
            jsonResponse(
                false,
                "Enter a valid follow-up date.",
                null,
                400
            );
        }

        // Verify that the class belongs to the faculty member.
        $classResult = supabaseRequest(
            "GET",
            "classes?select=id"
            . "&id=eq." . rawurlencode($classId)
            . "&teacher_id=eq." . rawurlencode($user["id"])
            . "&limit=1"
        );

        if (empty($classResult["data"])) {
            jsonResponse(
                false,
                "You are not authorized to access this class.",
                null,
                403
            );
        }

        // Verify that the student is enrolled in the class.
        $enrollmentResult = supabaseRequest(
            "GET",
            "enrollments?select=id"
            . "&student_id=eq." . rawurlencode($studentId)
            . "&class_id=eq." . rawurlencode($classId)
            . "&status=eq.enrolled"
            . "&limit=1"
        );

        if (empty($enrollmentResult["data"])) {
            jsonResponse(
                false,
                "The selected student is not enrolled in this class.",
                null,
                403
            );
        }

        // Save the academic support plan.
        $result = supabaseRequest(
            "POST",
            "interventions",
            [
                "student_id" => $studentId,
                "class_id" => $classId,
                "created_by" => $user["id"],
                "intervention_type" => $title,
                "description" => $description,
                "follow_up_date" => $dueDate,
                "status" => "open"
            ]
        );

        jsonResponse(
            true,
            "Academic support plan created successfully.",
            $result["data"]
        );
    }

    // GET STUDENT INTERVENTIONS
    if ($action === "get-student-interventions") {
        // Only authenticated students can access this.
        $user = requireRole(["student"]);
        // Retrieve the authenticated student's profile.
        $studentResult = supabaseRequest(
            "GET",
            "students?select=id"
            . "&user_id=eq." . rawurlencode($user["id"])
            . "&limit=1"
        );

        if (empty($studentResult["data"])) {
            jsonResponse(
                false,
                "Student profile not found.",
                null,
                404
            ); 
        }   

        $studentId = $studentResult["data"][0]["id"];
        // Retrieve support plans assigned to this student.
        $result = supabaseRequest(
            "GET",
            "interventions?select="
            . "id,student_id,class_id,"
            . "intervention_type,description,"
            . "intervention_date,follow_up_date,"
            . "status,outcome,created_at,"
            . "classes(id,subjects(subject_code,subject_name))"
            . "&student_id=eq." . rawurlencode($studentId)
            . "&order=created_at.desc"
        );

        jsonResponse(
            true,
            "Student support plans retrieved successfully.",
            $result["data"] ?? []
        );
    }

    // PROPOSE APPOINTMENT RESCHEDULE
    if ($action === "propose-appointment-reschedule") {
        $user = requireStudentOrFaculty();
        $appointmentId = $input["appointment_id"] ?? "";
        $proposedDate = $input["proposed_date"] ?? "";
        $reason = trim($input["reason"] ?? "");

        if (!isValidCurriculumUUID($appointmentId)) {
            jsonResponse(
                false,
                "Invalid appointment ID.",
                null,
                400
            );
        }

        if (
            empty($proposedDate) ||
            strtotime($proposedDate) === false
        ) {
            jsonResponse(
                false,
                "Invalid proposed appointment date.",
                null,
                400
            );
        }

        if ($reason === "" || strlen($reason) > 1000) {
            jsonResponse(
                false,
                "Provide a valid rescheduling reason.",
                null,
                400
            );
        }

        $result = supabaseRequest(
            "POST",
            "rpc/propose_appointment_reschedule",
            [
                "p_user_id" => $user["id"],
                "p_appointment_id" => $appointmentId,
                "p_proposed_date" => $proposedDate,
                "p_reason" => $reason
            ]
        );

        jsonResponse(
            true,
            "Reschedule request submitted successfully.",
            $result["data"],
            200
        );
    }

    // SAVE CONSULTATION NOTES AND RECOMMENDATION
    if ($action === "save-consultation") {
        $user = requireFacultyAccess();
        $appointmentId = $input["appointment_id"] ?? "";
        $notes = trim($input["notes"] ?? "");
        $recommendation = trim($input["recommendation"] ?? "");

        if (!isValidCurriculumUUID($appointmentId)) {
            jsonResponse(
                false,
                "Invalid appointment ID.",
                null,
                400
            );
        }

        if (strlen($notes) < 5 && strlen($recommendation) < 5) {
            jsonResponse(
                false,
                "Provide consultation notes or a recommendation.",
                null,
                400
            );
        }
        $result = supabaseRequest(
            "POST",
            "rpc/save_consultation",
            [
                "p_user_id" => $user["id"],
                "p_appointment_id" => $appointmentId,
                "p_notes" => $notes,
                "p_recommendation" => $recommendation
            ]
        );
        jsonResponse(
            true,
            "Consultation completed and notes saved successfully.",
            $result["data"],
            200
        );
    }

    // COMPLETE APPOINTMENT
    if ($action === "complete-appointment") {
        $user = requireFacultyAccess();
        $appointmentId = $input["appointment_id"] ?? "";

        if (!isValidCurriculumUUID($appointmentId)) {
            jsonResponse(
                false,
                "Invalid appointment ID.",
                null,
                400
            );
        }

        $result = supabaseRequest(
            "POST",
            "rpc/complete_appointment",
            [
                "p_user_id" => $user["id"],
                "p_appointment_id" => $appointmentId
            ]
        );

        jsonResponse(
            true,
            "Consultation completed successfully.",
            $result["data"],
            200
        );
    }

    // CANCEL APPOINTMENT
    if ($action === "cancel-appointment") {
        $user = requireStudentOrFaculty();
        $appointmentId = $input["appointment_id"] ?? "";

        if (!isValidCurriculumUUID($appointmentId)) {
            jsonResponse(
                false,
                "Invalid appointment ID.",
                null,
                400
            );
        }

        $result = supabaseRequest(
            "POST",
            "rpc/cancel_appointment",
            [   
                "p_user_id" => $user["id"],
                "p_appointment_id" => $appointmentId
            ]
        );

        jsonResponse(
            true,
            "Appointment cancelled successfully.",
            $result["data"],
            200
        );
    }

    // RESPOND TO APPOINTMENT
    if ($action === "respond-to-appointment") {
        // Both faculty and students can respond.
        $user = requireStudentOrFaculty();
        $appointmentId = $input["appointment_id"] ?? "";
        $decision = $input["decision"] ?? "";

        // Validate appointment ID.
        if (!isValidCurriculumUUID($appointmentId)) {
            jsonResponse(
                false,
                "Invalid appointment ID.",
                null,
                400
            );
        }

        // Validate decision.
        if (!in_array($decision, ["approve", "decline"], true)) {
            jsonResponse(
                false,
                "Invalid appointment decision.",
                null,
                400
            );
        }

        // Process the appointment response.
        $result = supabaseRequest(
            "POST",
            "rpc/respond_to_appointment",
            [
                "p_user_id" => $user["id"],
                "p_appointment_id" => $appointmentId,
                "p_decision" => $decision
            ]
        );

        $message = $decision === "approve"
        ? "Appointment approved successfully."
        : "Appointment declined successfully.";

        jsonResponse(
            true,
            $message,
            $result["data"],
            200
        );
    }

    // WITHDRAW APPOINTMENT RESCHEDULE
    if ($action === "withdraw-appointment-reschedule") {
        $user = requireStudentOrFaculty();
        $appointmentId = $input["appointment_id"] ?? "";    
        
        if (!isValidCurriculumUUID($appointmentId)) {
            jsonResponse(
                false,
                "Invalid appointment ID.",
                null,
                400
            );
        }

        $result = supabaseRequest(
            "POST",
            "rpc/withdraw_appointment_reschedule",
            [
                "p_user_id" => $user["id"],
                "p_appointment_id" => $appointmentId
            ]   
        );

        jsonResponse(
            true,
            "Proposed schedule withdrawn successfully.",
            $result["data"],
            200
        );
    }

    // RESPOND TO APPOINTMENT RESCHEDULE
    if ($action === "respond-to-appointment-reschedule") {
        $user = requireStudentOrFaculty();
        $appointmentId = $input["appointment_id"] ?? "";
        $decision = $input["decision"] ?? "";

        if (!isValidCurriculumUUID($appointmentId)) {
            jsonResponse(
                false,
                "Invalid appointment ID.",
                null,
                400
            );
        }

        if (!in_array($decision, ["accept", "reject"], true)) {
            jsonResponse(
                false,
                "Invalid reschedule decision.",
                null,
                400
            );
        }   

        $result = supabaseRequest(
            "POST",
            "rpc/respond_to_appointment_reschedule",
            [
                "p_user_id" => $user["id"],
                "p_appointment_id" => $appointmentId,
                "p_decision" => $decision
            ]
        );

        $message = $decision === "accept"
            ? "New appointment schedule accepted successfully."
            : "Proposed schedule rejected successfully.";

        jsonResponse(
            true,
            $message,
            $result["data"],
            200
        );
    }

    // CREATE FACULTY APPOINTMENT
    if ($action === "create-faculty-appointment") {
        // Only authenticated faculty can initiate appointments.
        $user = requireFacultyAccess();
        $studentId = $input["student_id"] ?? "";
        $classId = $input["class_id"] ?? "";
        $appointmentDate = $input["appointment_date"] ?? "";
        $reason = trim($input["reason"] ?? "");
        $mode = trim($input["mode"] ?? "");

        if (!in_array($mode, ["Online", "On campus"], true)) {
            jsonResponse(false, "Invalid appointment mode.", null, 400);
        }

        // Validate student ID.
        if (!isValidCurriculumUUID($studentId)) {
            jsonResponse(
                false,
                "Invalid student ID.",
                null,
                400
            );
        }

        // Validate class ID.
        if (!isValidCurriculumUUID($classId)) {
            jsonResponse(
                false,
                "Invalid class ID.",
                null,
                400
            );
        }

        // Validate appointment date.
        if (
            empty($appointmentDate) ||
            strtotime($appointmentDate) === false
        ) {
            jsonResponse(
                false,
                "Invalid appointment date.",
                null,
                400
            );
        }   

        // Validate consultation reason.
        if ($reason === "") {
            jsonResponse(
                false,
                "Appointment reason is required.",
                null,
                400
            );
        }

        if (strlen($reason) > 1000) {
            jsonResponse(
                false,
                "Appointment reason must not exceed 1000 characters.",
                null,
                400
            );
        }

        // Create appointment through Supabase RPC.
        $result = supabaseRequest(
            "POST",
            "rpc/create_faculty_appointment",
            [
                "p_user_id" => $user["id"],
                "p_student_id" => $studentId,
                "p_class_id" => $classId,
                "p_appointment_date" => $appointmentDate,
                "p_reason" => $reason,
                "p_mode" => $mode
            ]
        );

        jsonResponse(
            true,
            "Faculty appointment requested successfully.",
            $result["data"],
            201
        );
    }

    // CREATE STUDENT APPOINTMENT
    if ($action === "create-student-appointment") {
        // Only authenticated students can request appointments.
        $user = requireRole(["student"]);
        $classId = $input["class_id"] ?? "";
        $appointmentDate = $input["appointment_date"] ?? "";
        $reason = trim($input["reason"] ?? "");
        $mode = trim($input["mode"] ?? "");

        if (!in_array($mode, ["Online", "On campus"], true)) {
            jsonResponse(false, "Invalid appointment mode.", null, 400);
        }

        // Validate class ID.
        if (!isValidCurriculumUUID($classId)) {
            jsonResponse(
                false,
                "Invalid class ID.",
                null,
                400
            );
        }

        // Validate appointment date.
        if (
            empty($appointmentDate) ||
            strtotime($appointmentDate) === false
        ) {
            jsonResponse(
                false,
                "Invalid appointment date.",
                null,
                400
            );
        }

        // Validate reason.
        if ($reason === "") {
            jsonResponse(
                false,
                "Appointment reason is required.",
                null,
                400
            );
        }

        if (strlen($reason) > 1000) {
            jsonResponse(
                false,
                "Appointment reason must not exceed 1000 characters.",
                null,
                400
            );
        }

        // Create appointment through Supabase RPC.
        $result = supabaseRequest(
            "POST",
            "rpc/create_student_appointment",
            [   
                "p_user_id" => $user["id"],
                "p_class_id" => $classId,
                "p_appointment_date" => $appointmentDate,
                "p_reason" => $reason,
                "p_mode" => $mode
            ]
        );

        jsonResponse(
            true,
            "Appointment requested successfully.",
            $result["data"],
            201
        );
    }

    // GET APPOINTMENTS
    if ($action === "get-appointments") {
        $user = requireStudentOrFaculty();
        $query = "appointments?select="
            . "id,student_id,teacher_id,class_id,"
            . "appointment_date,reason,mode,status,notes,"
            . "requested_by,proposed_date,proposed_by,"
            . "proposal_reason,created_at,updated_at,"
            . "students(id,student_number,first_name,"
            . "middle_name,last_name),"
            . "users!appointments_teacher_id_fkey(id,full_name),"
            . "classes(id,subjects(subject_code,subject_name))";

        if (hasFacultyAccess($user)) {
            $query .= "&teacher_id=eq."
            . rawurlencode($user["id"]);
        } 
        else {  
            $studentResult = supabaseRequest(
                "GET",
                "students?select=id&user_id=eq."
                . rawurlencode($user["id"])
                . "&limit=1"
            );

            $student = $studentResult["data"][0] ?? null;
            if (!$student) {
                jsonResponse(
                    false,
                    "Student profile not found.",
                    null,
                    404
                ); 
            }
            $query .= "&student_id=eq."
            . rawurlencode($student["id"]);
        }
        $query .= "&order=appointment_date.asc";
        $result = supabaseRequest("GET", $query);
        jsonResponse(
            true,
            "Appointments retrieved successfully.",
            $result["data"] ?? []
        );
    }

    // GET FACULTY CONSULTATION AVAILABILITY
    if ($action === "get-faculty-availability") {

    $user = requireStudentOrFaculty();

    // Determine whose consultation availability to retrieve.
    if (hasFacultyAccess($user)) {

        $teacherId = $user["id"];

    } else {

        $teacherId = $input["teacher_id"] ?? "";

        if (!isValidCurriculumUUID($teacherId)) {
            jsonResponse(
                false,
                "Invalid faculty ID.",
                null,
                400
            );
        }

        // Retrieve the authenticated student's profile.
        $studentResult = supabaseRequest(
            "GET",
            "students?select=id"
            . "&user_id=eq." . rawurlencode($user["id"])
            . "&limit=1"
        );

        $student = $studentResult["data"][0] ?? null;

        if (!$student) {
            jsonResponse(
                false,
                "Student profile not found.",
                null,
                404
            );
        }

        // Verify that the selected professor teaches the student.
        $enrollmentResult = supabaseRequest(
            "GET",
            "enrollments?select=id,classes!inner(teacher_id)"
            . "&student_id=eq." . rawurlencode($student["id"])
            . "&status=eq.enrolled"
            . "&classes.teacher_id=eq." . rawurlencode($teacherId)
            . "&classes.academic_year=eq.2026-2027"
            . "&classes.semester=eq." . rawurlencode("1st Semester")
            . "&limit=1"
        );

        if (empty($enrollmentResult["data"])) {
            jsonResponse(
                false,
                "You are not currently enrolled in a class under this faculty member.",
                null,
                403
            );
        }
    }

    // Retrieve the professor's consultation availability.
    $result = supabaseRequest(
        "GET",
        "faculty_availability?select="
        . "id,teacher_id,day_of_week,"
        . "start_time,end_time,slot_minutes,"
        . "created_at,updated_at"
        . "&teacher_id=eq." . rawurlencode($teacherId)
        . "&order=day_of_week.asc"
    );

    jsonResponse(
        true,
        "Consultation availability retrieved successfully.",
        $result["data"] ?? []
    );
}

    // SAVE FACULTY CONSULTATION AVAILABILITY
    if ($action === "save-faculty-availability") {  
        $user = requireFacultyAccess();
        // Retrieve submitted information.
        $days = $input["days"] ?? [];
        $startTime = $input["start_time"] ?? "";
        $endTime = $input["end_time"] ?? "";

        // Validate selected consultation days.
        if (!is_array($days) || empty($days)) {
            jsonResponse(
                false,
                "Select at least one consultation day.",
                null,
                400
            );
        }

        foreach ($days as $day) {
            if (!is_int($day) || $day < 0 || $day > 6) {
                jsonResponse(
                    false,
                    "Invalid consultation day.",
                    null,
                    400
                );
            }
        }

        // Remove duplicate days.
        $days = array_values(array_unique($days));
        sort($days);

        // Validate the time format.
        $timePattern = '/^(?:[01]\d|2[0-3]):[0-5]\d$/';

        if (
            !is_string($startTime) ||
            !is_string($endTime) ||
            !preg_match($timePattern, $startTime) ||
            !preg_match($timePattern, $endTime)
        ) {
            jsonResponse(
                false,
                "Enter valid consultation hours.",
                null,
                400
            );  
        }   

        // Convert times to minutes for validation.
        [$startHour, $startMinute] = explode(":", $startTime);
        [$endHour, $endMinute] = explode(":", $endTime);
        $startMinutes = ((int) $startHour * 60) + (int) $startMinute;
        $endMinutes = ((int) $endHour * 60) + (int) $endMinute;

        // Require at least one 30-minute consultation slot.
        if ($endMinutes - $startMinutes < 30) {
            jsonResponse(
                false,
                "Consultation hours must allow at least one 30-minute slot.",
                null,
                400
            );
        }

        // Save availability using the PostgreSQL function.
        $result = supabaseRequest(
            "POST",
            "rpc/save_faculty_availability",
            [   
                "p_teacher_id" => $user["id"],
                "p_days" => $days,
                "p_start_time" => $startTime,
                "p_end_time" => $endTime
            ]
        );
        jsonResponse(
            true,
            "Consultation availability saved successfully.",
            $result["data"] ?? []
        );
    }

    // GET FACULTY INTERVENTIONS
    if ($action === "get-faculty-interventions") {
        // Only authenticated faculty members can access this.
        $user = requireFacultyAccess();
        // Retrieve interventions created by the faculty member.
        $result = supabaseRequest(
            "GET",
            "interventions?select="
            . "id,student_id,class_id,created_by,"
            . "intervention_type,description,action_taken,"
            . "intervention_date,follow_up_date,"
            . "status,outcome,created_at,"
            . "students(id,student_number,first_name,"
            . "middle_name,last_name),"
            . "classes(id,teacher_id,subjects(subject_code,subject_name))"
            . "&created_by=eq." . rawurlencode($user["id"])
            . "&order=created_at.desc"
        );

        // Return faculty intervention records.
        jsonResponse(
            true,
            "Faculty interventions retrieved successfully.",
            $result["data"] ?? []
        );
    }

    // GET USER NOTIFICATIONS
    if ($action === "get-notifications") {
        $user = requireRole([
            "student",
            "teacher",
            "admin",
            "super_admin"
        ]);

        $result = supabaseRequest(
            "GET",
            "notifications?select=id,user_id,title,message,is_read,created_at,category"
            . "&user_id=eq." . rawurlencode($user["id"])
            . "&order=created_at.desc"
            . "&limit=100"
        );

        jsonResponse(
            true,
            "Notifications retrieved successfully.",
            $result["data"] ?? []
        );
    }

    // MARK ONE NOTIFICATION AS READ
    if ($action === "mark-notification-read") {
        $user = requireRole([
            "student",
            "teacher",
            "admin",
            "super_admin"
        ]);

        $notificationId = $input["notification_id"] ?? "";

        if (!isValidCurriculumUUID($notificationId)) {
            jsonResponse(
                false,
                "Invalid notification ID.",
                null,
                400
            );
        }

        $result = supabaseRequest(
            "PATCH",
            "notifications?id=eq."
            . rawurlencode($notificationId)
            . "&user_id=eq."
            . rawurlencode($user["id"]),
            ["is_read" => true]
        );

        jsonResponse(
            true,
            "Notification marked as read.",
            $result["data"] ?? []
        );
    }

    // MARK ALL NOTIFICATIONS AS READ
    if ($action === "mark-all-notifications-read") {
        $user = requireRole([
            "student",
            "teacher",
            "admin",
            "super_admin"
        ]);

        $result = supabaseRequest(
            "PATCH",
            "notifications?user_id=eq."
            . rawurlencode($user["id"])
            . "&is_read=eq.false",
            ["is_read" => true]
        );

        jsonResponse(
            true,
            "All notifications marked as read.",
            $result["data"] ?? []
        );
    }


    // GET STUDENT CURRICULUM
    if ($action === "get-student-curriculum") {
        $user = requireRole(["student"]);
        // Retrieve the authenticated student's program.
        $studentResult = supabaseRequest(
            "GET",
            "students?select=id,program&user_id=eq." .
            urlencode($user["id"])
        );

        if (empty($studentResult["data"])) {
            jsonResponse(
                false,
                "Student profile not found.",
                null,
                404
            );
        }

        $student = $studentResult["data"][0];
        $program = $student["program"];

        // Retrieve subjects belonging to the student's program.
        $curriculumResult = supabaseRequest(
            "GET",
            "curriculum_subjects?" .
            "select=id,subject_id,year_level,semester,alternative_group," .
            "subjects(id,subject_code,subject_name,units)" .
            "&program=eq." . urlencode($program) .
            "&order=year_level.asc,semester.asc"
        );

        $subjects = [];
        $prerequisites = [];
        foreach ($curriculumResult["data"] as $entry) {
            $subject = $entry["subjects"];
            $subjects[] = [
                "id" => $entry["subject_id"],
                "curriculum_subject_id" => $entry["id"],
                "subject_code" => $subject["subject_code"],
                "subject_name" => $subject["subject_name"],
                "units" => $subject["units"],
                "year_level" => $entry["year_level"],
                "semester" => $entry["semester"],
                "alternative_group" => $entry["alternative_group"]
            ];
        }

        // Retrieve program-specific prerequisites.
        $curriculumIds = array_column(
            $curriculumResult["data"],
            "id"
        );
        error_log(
            "Curriculum IDs count: " . count($curriculumIds)
        );

        if (!empty($curriculumIds)) {
            $prerequisiteResult = supabaseRequest(
                "GET",
                "curriculum_prerequisites?" .
                "select=id,curriculum_subject_id,prerequisite_subject_id" .
                "&curriculum_subject_id=in.(" .
                implode(",", $curriculumIds) . ")"
            );
            error_log(
                "Prerequisite result: " .
                json_encode($prerequisiteResult)
            );

            $subjectMap = [];
            foreach ($subjects as $subject) {
                $subjectMap[$subject["curriculum_subject_id"]] =
                $subject["id"];
            }
            foreach ($prerequisiteResult["data"] as $entry) {
                $curriculumSubjectId = $entry["curriculum_subject_id"];
                if (!isset($subjectMap[$curriculumSubjectId])) {
                    continue;
                }

                $prerequisites[] = [
                    "id" => $entry["id"],
                    "subject_id" => $subjectMap[$curriculumSubjectId],
                    "prerequisite_subject_id" =>
                    $entry["prerequisite_subject_id"]
                ];
            }

            error_log(
                "Processed prerequisites count: " . count($prerequisites)
            );
        }

        jsonResponse(
            true,
            "Student curriculum retrieved successfully.",
            [
                "program" => $program,
                "subjects" => $subjects,
                "prerequisites" => $prerequisites
            ]
        );
    }

    // GET STUDENT ACADEMIC RECORDS
    if ($action === "get-student-academic-records") {
        $user = requireRole(["student"]);
        // Retrieve the authenticated student's profile.
        $studentResult = supabaseRequest(
            "GET",
            "students?select=id&user_id=eq."
            . rawurlencode($user["id"])
            . "&limit=1"
        );  

        $student = $studentResult["data"][0] ?? null;
        if (!$student) {
            jsonResponse(
                false,
                "Student profile not found.",
                null,
                404
            );
        }

        $studentId = $student["id"];
        // Retrieve the student's enrolled classes.
        $enrollmentResult = supabaseRequest(
            "GET",
            "enrollments?select=id,student_id,class_id,"
            . "status,enrollment_date,classes(*,subjects(*))"
            . "&student_id=eq."
            . rawurlencode($studentId)
            . "&status=in.(enrolled,completed)"
        );

        $enrollments = $enrollmentResult["data"] ?? [];

        if (empty($enrollments)) {
            jsonResponse(
                true,
                "No enrolled classes found.",
                [
                    "enrollments" => [],
                    "assessments" => [],
                    "grades" => []
                ]
            );
        }

        $teacherIds = array_values(
            array_unique(
                array_filter(
                    array_map(function ($e) {
                        return $e["classes"]["teacher_id"] ?? null;
                    }, $enrollments)
                )
            )
        );

        $teacherNames = [];
        if ($teacherIds) {
            $teachers = supabaseRequest(
                "GET",
                "users?select=id,full_name&id=in."
                . rawurlencode(
                    "(" . implode(",", $teacherIds) . ")"
                )
            );
            foreach ($teachers["data"] ?? [] as $teacher) {
                $teacherNames[$teacher["id"]] = $teacher["full_name"];
            }
        }

        foreach ($enrollments as &$enrollment) {
            if (!empty($enrollment["classes"])) {
                $enrollment["classes"]["instructor_name"] = $teacherNames[
                    $enrollment["classes"]["teacher_id"] ?? ""
                ] ?? null;
            }
        }

        unset($enrollment);
        // Retrieve the student's class IDs.
        $classIds = array_unique(
            array_column($enrollments, "class_id")
        );
        $classFilter = rawurlencode(
            "(" . implode(",", $classIds) . ")"
        );

        // Retrieve the assessment structures.
        $assessmentResult = supabaseRequest(
            "GET",
            "class_assessments?select=*"
            . "&class_id=in." . $classFilter
            . "&order=created_at.asc,id.asc"
        );

        // Retrieve the student's enrollment IDs.
        $enrollmentIds = array_column(
            $enrollments,
            "id"
        );

        $enrollmentFilter = rawurlencode(
            "(" . implode(",", $enrollmentIds) . ")"
        );

        // Retrieve only the authenticated student's grades.
        $gradeResult = supabaseRequest(
            "GET",
            "grades?select=id,enrollment_id,assessment_id,"
            . "assessment_name,assessment_type,"
            . "score,maximum_score,remarks,graded_at"
            . "&enrollment_id=in." . $enrollmentFilter
        );

        jsonResponse(
            true,
            "Student academic records retrieved successfully.",
            [   
                "enrollments" => $enrollments,
                "assessments" => $assessmentResult["data"] ?? [],
                "grades" => $gradeResult["data"] ?? []
            ]
        );
    }

    // GET ALL FACULTY GRADEBOOK DATA
    if ($action === "get-faculty-gradebook") {
        // Only authenticated faculty members can access this.
        $user = requireFacultyAccess();
        $historicalId = $input["historical_class_id"] ?? "";
        if (
            $historicalId !== "" &&
            !isValidCurriculumUUID($historicalId)
        ) {
            jsonResponse(
                false,
                "Invalid class ID.",
                null,
                400
            );
        }

        $periodFilter = $historicalId !== ""
        ? "&academic_year=lt.2026-2027&id=eq."
        . rawurlencode($historicalId)
        : "&academic_year=eq.2026-2027&semester=eq."
        . rawurlencode("1st Semester");

        // Retrieve classes assigned to the faculty member.
        $classResult = supabaseRequest(
            "GET",
            "classes?select=id"
            . "&teacher_id=eq."
            . rawurlencode($user["id"])
            . $periodFilter
        );

        $classes = $classResult["data"] ?? [];
        // Return empty records if no classes are assigned.
        if (empty($classes)) {
            jsonResponse(
                true,
                "No assigned classes found.",
                [
                    "enrollments" => [],
                    "assessments" => [],
                    "grades" => []
                ]
            );
            if ($historicalId !== "") {
                jsonResponse(
                    false,
                    "Historical class not found or access denied.",
                    null,
                    403
                );
            }
        }

        // Collect authorized class IDs.
        $classIds = array_column($classes, "id");
        $classFilter = rawurlencode(
            "(" . implode(",", $classIds) . ")"
        );

        // Retrieve all enrolled students.
        $enrollmentResult = supabaseRequest(
            "GET",
            "enrollments?select="
            . "id,student_id,class_id,status,enrollment_date,"
            . "students(id,student_number,first_name,"
            . "middle_name,last_name,year_level,program)"
            . "&class_id=in." . $classFilter
            . (
                $historicalId !== ""
                ? "&status=eq.completed"
                : "&status=eq.enrolled"
            ) 
        );

        // Retrieve all assessment structures.
        $assessmentResult = supabaseRequest(
            "GET",
            "class_assessments?select=*"
            . "&class_id=in." . $classFilter
            . "&order=created_at.asc,id.asc"
        );

        // Retrieve all grades belonging to assigned classes.
        $gradeResult = supabaseRequest(
            "GET",
            "grades?select="
            . "id,enrollment_id,assessment_id,"
            . "assessment_name,assessment_type,"
            . "score,maximum_score,remarks,"
            . "graded_by,graded_at,"
            . "enrollments!inner("
            . "id,student_id,class_id,"
            . "students(id,student_number,first_name,"
            . "middle_name,last_name))"
            . "&enrollments.class_id=in." . $classFilter
            . "&order=graded_at.desc"
        );

        // Return all gradebook information together.
        jsonResponse(
            true,
            "Faculty gradebook retrieved successfully.",
            [
                "enrollments" => $enrollmentResult["data"] ?? [],
                "assessments" => $assessmentResult["data"] ?? [],
                "grades" => $gradeResult["data"] ?? []
            ]
        );
    }

    // GET GRADES FOR A FACULTY CLASS
    if ($action === "get-class-grades") {   
        $user = requireFacultyAccess();   
        $classId = $input["class_id"] ?? "";

        if (!isValidCurriculumUUID($classId)) {
            jsonResponse(
                false,
                "Invalid class ID.",
                null,
                400
            );
        }

        // Verify that the class belongs to the authenticated faculty member.
        $classResult = supabaseRequest(
            "GET",
            "classes?select=id"
            . "&id=eq." . rawurlencode($classId)
            . "&teacher_id=eq." . rawurlencode($user["id"])
            . "&limit=1"
        );
        if (empty($classResult["data"])) {
            jsonResponse(
                false,
                "Class not found or you are not authorized to access it.",
                null,
                403
            );
        }

        // Retrieve assessment grades belonging to this class.
        $result = supabaseRequest(
            "GET",
            "grades?select="
            . "id,enrollment_id,assessment_id,assessment_name,assessment_type,"
            . "score,maximum_score,remarks,graded_by,graded_at,"
            . "enrollments!inner("
            . "id,student_id,class_id,"
            . "students(id,student_number,first_name,middle_name,last_name)"
            . ")"
            . "&enrollments.class_id=eq."
            . rawurlencode($classId)
            . "&order=graded_at.desc"
        );
        jsonResponse(
            true,
            "Class grades retrieved successfully.",
            $result["data"]
        );
    }

    if ($action === "add-class-assessment") {
        $user = requireFacultyAccess();
        $classId = $input["class_id"] ?? "";
        $assessmentName = trim($input["assessment_name"] ?? "");
        $category = trim($input["category"] ?? "");
        $weight = $input["weight"] ?? null;

        // Validate class ID.
        if (!isValidCurriculumUUID($classId)) {
            jsonResponse(false, "Invalid class ID.", null, 400);
        }

        // Validate assessment name.
        if ($assessmentName === "" || strlen($assessmentName) > 40) {
            jsonResponse(false, "Invalid assessment name.", null, 400);
        }   

        // Validate category.
        $allowedCategories = [
            "Quizzes",
            "Activities",
            "Projects",
            "Examinations",
            "Other"
        ];

        if (!in_array($category, $allowedCategories, true)) {
            jsonResponse(false, "Invalid assessment category.", null, 400);
        }

        // Validate assessment weight.
        if (
            !is_numeric($weight) ||
            !is_finite((float) $weight) ||
            (float) $weight < 0.1 ||
            (float) $weight > 100
        ) {
            jsonResponse(
                false,
                "Assessment weight must be between 0.1 and 100.",
                null,
                400
            );
        }

        // Verify that the professor owns the class.
        $classResult = supabaseRequest(
            "GET",
            "classes?select=id"
            . "&id=eq." . rawurlencode($classId)
            . "&teacher_id=eq." . rawurlencode($user["id"])
            . "&limit=1"
        ); 

        if (empty($classResult["data"])) {
            jsonResponse(
                false,
                "Class not found or you are not authorized to access it.",
                null,
                403
            );
        }

        // Execute the Supabase database function.
        $result = supabaseRequest(
            "POST",
            "rpc/add_class_assessment",
            [
                "p_class_id" => $classId,
                "p_assessment_name" => $assessmentName,
                "p_category" => $category,
                "p_weight" => (float) $weight
            ]
        );

        jsonResponse(
            true,
            "Assessment added and weights rebalanced successfully.",
            $result["data"]
        );
    }

    if (
        $action === "update-assessment-weights" ||
        $action === "delete-class-assessment"
    ) {
        $user = requireFacultyAccess();
        $classId = $input["class_id"] ?? "";
        // Validate class ID.
        if (!isValidCurriculumUUID($classId)) {
            jsonResponse(false, "Invalid class ID.", null, 400);
        }
        
        // Verify class ownership.
        $classResult = supabaseRequest(
            "GET",
            "classes?select=id"
            . "&id=eq." . rawurlencode($classId)
            . "&teacher_id=eq." . rawurlencode($user["id"])
            . "&limit=1"
        );

        if (empty($classResult["data"])) {
            jsonResponse(
                false,
                "Class not found or you are not authorized to access it.",
                null,
                403
            );
        }

        // UPDATE ASSESSMENT WEIGHTS
        if ($action === "update-assessment-weights") {
            $weights = $input["weights"] ?? null;
            if (!is_array($weights) || empty($weights)) {
                jsonResponse(
                    false,
                    "Invalid assessment weights.",
                    null,
                    400
                );
            }
            $result = supabaseRequest(
                "POST",
                "rpc/update_assessment_weights",
                [
                    "p_class_id" => $classId,
                    "p_weights" => $weights
                ]
            );
            jsonResponse(
                true,
                "Assessment weights saved successfully.",
                $result["data"]
            );
        }

        // DELETE ASSESSMENT
        if ($action === "delete-class-assessment") {
            $assessmentId = $input["assessment_id"] ?? "";
            if (!isValidCurriculumUUID($assessmentId)) {
                jsonResponse(
                    false,
                    "Invalid assessment ID.",
                    null,
                    400
                );
            }
            $result = supabaseRequest(
                "POST",
                "rpc/delete_class_assessment",
                [   
                    "p_class_id" => $classId,
                    "p_assessment_id" => $assessmentId
                ]
            );
            jsonResponse(
                true,
                "Assessment deleted and weights rebalanced successfully.",
                $result["data"]
            );
        }
    }

    // GET CLASS ASSESSMENTS
    if ($action === "get-class-assessments") {
        $user = requireFacultyAccess();
        $classId = $input["class_id"] ?? "";

        if (!isValidCurriculumUUID($classId)) {
            jsonResponse(false, "Invalid class ID.", null, 400);
        }   

        // Verify that this class belongs to the logged-in faculty member.
        $classResult = supabaseRequest(
            "GET",
            "classes?select=id"
            . "&id=eq." . rawurlencode($classId)
            . "&teacher_id=eq." . rawurlencode($user["id"])
            . "&limit=1"
        );
        if (empty($classResult["data"])) {
            jsonResponse(
                false,
                "Class not found or you are not authorized to access it.",
                null,
                403 
            );
        }

        // Retrieve the individual assessments for this class.
        $assessmentResult = supabaseRequest(
            "GET",
            "class_assessments?select=*"
            . "&class_id=eq." . rawurlencode($classId)
        );
        if (!isset($assessmentResult["data"]) ||
        !is_array($assessmentResult["data"])) {
            throw new Exception("Invalid class assessment response.");
        }
        jsonResponse(
            true,
            "Class assessments retrieved successfully.",
            $assessmentResult["data"]
        );  
    }

    // BULK SAVE CLASS GRADES
    if ($action === "bulk-save-class-grades") {
        $user = requireFacultyAccess();

        $classId = $input["class_id"] ?? "";
        $grades = $input["grades"] ?? null;

        // Validate class ID.
        if (
            !is_string($classId) ||
            !isValidCurriculumUUID($classId)
        ) {
            jsonResponse(
                false,
                "Invalid class ID.",
                null,
                400
            );
        }

        // Validate the grade collection.
        if (
            !is_array($grades) ||
            empty($grades) ||
            count($grades) > 2000
        ) {
            jsonResponse(
                false,
                "Submit between 1 and 2000 grades per import.",
                null,
                400
            );
        }

        // Verify class ownership and academic period.
        $classResult = supabaseRequest(
            "GET",
            "classes?select=id"
            . "&id=eq." . rawurlencode($classId)
            . "&teacher_id=eq." . rawurlencode($user["id"])
            . "&academic_year=eq.2026-2027"
            . "&semester=eq." . rawurlencode("1st Semester")
            . "&limit=1"
        );

        if (empty($classResult["data"])) {
            jsonResponse(
                false,
                "You are not authorized to modify this class.",
                null,
                403
            );
        }

        $validatedGrades = [];
        $seenGrades = [];

        // Validate every submitted grade.
        foreach ($grades as $grade) {
            if (!is_array($grade)) {
                jsonResponse(
                    false,
                    "Invalid grade record.",
                    null,
                    400
                );
            }

            $enrollmentId = $grade["enrollment_id"] ?? "";
            $assessmentId = $grade["assessment_id"] ?? "";
            $score = $grade["score"] ?? null;

            // Validate enrollment ID.
            if (
                !is_string($enrollmentId) ||
                !isValidCurriculumUUID($enrollmentId)
            ) {
                jsonResponse(
                    false,
                    "Invalid enrollment ID.",
                    null,
                    400
                );
            }

            // Validate assessment ID.
            if (
                !is_string($assessmentId) ||
                !isValidCurriculumUUID($assessmentId)
            ) {
                jsonResponse(
                    false,
                    "Invalid assessment ID.",
                    null,
                    400
                );
            }

            // Validate score.
            if (
                !is_numeric($score) ||
                !is_finite((float) $score) ||
                (float) $score < 0 ||
                (float) $score > 100
            ) {
                jsonResponse(
                    false,
                    "Scores must be between 0 and 100.",
                    null,
                    400
                );
            }

            // Reject duplicate grade entries.
            $gradeKey =
                strtolower($enrollmentId)
                . ":"
                . strtolower($assessmentId);

            if (isset($seenGrades[$gradeKey])) {
                jsonResponse(
                    false,
                    "Duplicate grade entries found.",
                    null,
                    400
                );
            }

            $seenGrades[$gradeKey] = true;

            // Prepare validated database payload.
            $validatedGrades[] = [
                "enrollment_id" => $enrollmentId,
                "assessment_id" => $assessmentId,
                "score" => (float) $score
            ];
        }

        // Execute the transactional database function.
        try {
            $result = supabaseRequest(
                "POST",
                "rpc/bulk_save_class_grades",
                [
                    "p_teacher_id" => $user["id"],
                    "p_class_id" => $classId,
                    "p_grades" => $validatedGrades
                ]
            );
        } catch (Exception $error) {
            error_log(
                "Bulk grade saving error: "
                . $error->getMessage()
            );

            jsonResponse(
                false,
                "Unable to confirm the grade import. "
                . "Refresh the class record before retrying.",
                null,
                500
            );
        }

        $summary = $result["data"] ?? null;

        if (
            !is_array($summary) ||
            !isset(
                $summary["submitted"],
                $summary["saved"],
                $summary["unchanged"]
            )
        ) {
            jsonResponse(
                false,
                "Unable to confirm the import result. "
                . "Refresh the class record before retrying.",
                null,
                500
            );
        }

        jsonResponse(
            true,
            "Class grades imported successfully.",
            $summary
        );
    }

    // SAVE OR UPDATE A CLASS GRADE
    if ($action === "save-class-grade") {
        $user = requireFacultyAccess();
        $enrollmentId = $input["enrollment_id"] ?? "";
        $gradeId = $input["grade_id"] ?? "";
        $assessmentId = $input["assessment_id"] ?? "";
        $score = $input["score"] ?? null;
        $maximumScore = $input["maximum_score"] ?? null;
        $remarks = trim($input["remarks"] ?? "");

        // Validate enrollment ID.
        if (!isValidCurriculumUUID($enrollmentId)) {
            jsonResponse(false, "Invalid enrollment ID.", null, 400);
        }

        // Validate assessment ID.
        if (!isValidCurriculumUUID($assessmentId)) {
            jsonResponse(false, "Invalid assessment ID.", null, 400);
        }

        // Validate grade ID when updating.
        if (
            $gradeId !== "" &&
            !isValidCurriculumUUID($gradeId)
        ) { 
            jsonResponse(false, "Invalid grade ID.", null, 400);
        }

        // Validate score and maximum score.
        if (
            !is_numeric($score) ||
            !is_numeric($maximumScore) ||
            (float)$score < 0 ||
            (float)$maximumScore <= 0 ||
            (float)$score > (float)$maximumScore
        ) {
            jsonResponse(
                false,
                "Invalid score. The score must be between zero and the maximum score.",
                null,
                400
            );
        }

        // Verify that the enrollment exists.
        $enrollmentResult = supabaseRequest(
            "GET",
            "enrollments?select=id,class_id&status=eq.enrolled"
            . "&id=eq." . rawurlencode($enrollmentId)
            . "&limit=1"
        );

        if (empty($enrollmentResult["data"])) {
            jsonResponse(false, "Enrollment not found.", null, 404);
        }

        $classId = $enrollmentResult["data"][0]["class_id"];
        // Verify class ownership.
        $classResult = supabaseRequest(
            "GET",
            "classes?select=id"
            . "&academic_year=eq.2026-2027"
            . "&semester=eq." . rawurlencode("1st Semester")
            . "&id=eq." . rawurlencode($classId)
            . "&teacher_id=eq." . rawurlencode($user["id"])
            . "&limit=1"
        );

        if (empty($classResult["data"])) {
            jsonResponse(
                false,
                "You are not authorized to save grades for this class.",
                null,
                403
            );
        }

        // Verify that the assessment belongs to this class.
        $assessmentResult = supabaseRequest(
            "GET",
            "class_assessments?select=id,class_id,assessment_name,category,weight"
            . "&id=eq." . rawurlencode($assessmentId)
            . "&class_id=eq." . rawurlencode($classId)
            . "&limit=1"
        );

        if (empty($assessmentResult["data"])) {
            jsonResponse(
                false,
                "Assessment not found or does not belong to this class.",
                null,
                404
            );
        }

        $assessment = $assessmentResult["data"][0];
        // Prepare grade information using the database assessment details.
        $gradeData = [
            "assessment_id" => $assessmentId,
            "assessment_name" => $assessment["assessment_name"],
            "assessment_type" => $assessment["category"],
            "score" => (float)$score,
            "maximum_score" => (float)$maximumScore,
            "remarks" => $remarks !== "" ? $remarks : null,
            "graded_by" => $user["id"],
            "graded_at" => gmdate("c")
        ];

        // UPDATE EXISTING GRADE
        if ($gradeId !== "") {
            $existingGrade = supabaseRequest(
                "GET",
                "grades?select=id"
                . "&id=eq." . rawurlencode($gradeId)
                . "&enrollment_id=eq." . rawurlencode($enrollmentId)
                . "&assessment_id=eq." . rawurlencode($assessmentId)
                . "&limit=1"
            );

            if (empty($existingGrade["data"])) {
                jsonResponse(
                    false,
                    "Grade not found for this enrollment and assessment.",
                    null,
                    404
                );
            }

            $result = supabaseRequest(
                "PATCH",
                "grades?id=eq." . rawurlencode($gradeId)
                . "&enrollment_id=eq." . rawurlencode($enrollmentId)
                . "&assessment_id=eq." . rawurlencode($assessmentId),
                $gradeData,
                "return=representation"
            );
            jsonResponse(
                true,
                "Grade updated successfully.",
                $result["data"]
            );  
        }

        // INSERT NEW GRADE
        $gradeData["enrollment_id"] = $enrollmentId;
        $result = supabaseRequest(
            "POST",
            "grades",
            $gradeData,
            "return=representation"
        );
        jsonResponse(
            true,
            "Grade saved successfully.",
            $result["data"]
        );
    }

    // UNKNOWN ACTION
    jsonResponse(
        false,
        "Invalid curriculum action.",
        null,
        400
    );  
} 

catch (Exception $e) {
    $errorMessage = $e->getMessage();
    error_log("Curriculum API error: " . $errorMessage);
    // Foreign-key constraint violation.
    // (Supabase puts the code in a separate field, so also match the message text.)
    if (
        strpos($errorMessage, "23503") !== false ||
        stripos($errorMessage, "foreign key constraint") !== false
    ) {
        if ($action === "delete-subject") {
            jsonResponse(
                false,
                "This subject cannot be deleted because it is still used by a class, a program curriculum, or a prerequisite. Remove it from those first.",
                null,
                409
            );
        }
        jsonResponse(
            false,
            "This operation cannot be completed because the record is referenced by another database record.",
            null,
            409
        );
    }

    // Duplicate database record.
    if (
        strpos($errorMessage, "23505") !== false ||
        stripos($errorMessage, "duplicate key") !== false
    ) {
        jsonResponse(
            false,
            in_array($action, ["create-subject", "update-subject"], true)
                ? "This subject code already exists."
                : "This record already exists.",
            null,
            409
        );
    }
    jsonResponse(
        false,
        "Unable to process the curriculum request. Please try again.",
        null,
        500
    );
}