import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router';
import { ACADEMIC_MANAGE_ROLES, ATTENDANCE_STAFF_ROLES, EXAM_MANAGE_ROLES, EXAM_VIEW_ROLES, FEE_APPROVE_ROLES, FEE_STAFF_ROLES, GUARDIAN_MANAGE_ROLES, MODULES, NOTICE_STAFF_ROLES, PLATFORM_MODULES, RESULTS_VIEW_ROLES, STUDENT_MANAGE_ROLES, TIMETABLE_MANAGE_ROLES, TIMETABLE_VIEW_ROLES } from '@smc/shared';
import AppLayout from './layouts/AppLayout.jsx';
import PlatformLayout from './layouts/PlatformLayout.jsx';
import GuestRoute from './routes/GuestRoute.jsx';
import ProtectedRoute from './routes/ProtectedRoute.jsx';
import RoleRoute from './routes/RoleRoute.jsx';
import SchoolAccessRoute from './routes/SchoolAccessRoute.jsx';
import PlatformGuestRoute from './routes/PlatformGuestRoute.jsx';
import PlatformProtectedRoute from './routes/PlatformProtectedRoute.jsx';
import PlatformRoleRoute from './routes/PlatformRoleRoute.jsx';

// The first screens anyone sees load with the app; every other page is fetched
// the first time it is opened (DashboardShell shows a spinner meanwhile).
import LoginPage from './pages/Auth/LoginPage.jsx';
import DashboardPage from './pages/Dashboard/DashboardPage.jsx';
import NotFoundPage from './pages/System/NotFoundPage.jsx';
import LoadingSpinner from './components/common/LoadingSpinner.jsx';

const RegisterSchoolPage = lazy(() => import('./pages/Auth/RegisterSchoolPage.jsx'));
const ChangePasswordPage = lazy(() => import('./pages/Auth/ChangePasswordPage.jsx'));
const StudentsPage = lazy(() => import('./pages/Students/StudentsPage.jsx'));
const StudentFormPage = lazy(() => import('./pages/Students/StudentFormPage.jsx'));
const StudentProfilePage = lazy(() => import('./pages/Students/StudentProfilePage.jsx'));
const StaffDashboardPage = lazy(() => import('./pages/Staff/StaffDashboardPage.jsx'));
const StaffDirectoryPage = lazy(() => import('./pages/Staff/StaffDirectoryPage.jsx'));
const TeachersPage = lazy(() => import('./pages/Staff/TeachersPage.jsx'));
const SupportStaffPage = lazy(() => import('./pages/Staff/SupportStaffPage.jsx'));
const DepartmentsPage = lazy(() => import('./pages/Staff/DepartmentsPage.jsx'));
const StaffFormPage = lazy(() => import('./pages/Staff/StaffFormPage.jsx'));
const StaffProfilePage = lazy(() => import('./pages/Staff/StaffProfilePage.jsx'));
const GuardiansPage = lazy(() => import('./pages/Guardians/GuardiansPage.jsx'));
const MyChildrenPage = lazy(() => import('./pages/MyChildren/MyChildrenPage.jsx'));
const GuardianFormPage = lazy(() => import('./pages/Guardians/GuardianFormPage.jsx'));
const GuardianProfilePage = lazy(() => import('./pages/Guardians/GuardianProfilePage.jsx'));
const ClassesPage = lazy(() => import('./pages/Classes/ClassesPage.jsx'));
const AcademicYearsPage = lazy(() => import('./pages/Classes/AcademicYearsPage.jsx'));
const GradesPage = lazy(() => import('./pages/Classes/GradesPage.jsx'));
const ClassListPage = lazy(() => import('./pages/Classes/ClassListPage.jsx'));
const ClassDetailsPage = lazy(() => import('./pages/Classes/ClassDetailsPage.jsx'));
const SubjectsPage = lazy(() => import('./pages/Classes/SubjectsPage.jsx'));
const AllocationsPage = lazy(() => import('./pages/Classes/AllocationsPage.jsx'));
const TeachingStructurePage = lazy(() => import('./pages/Classes/TeachingStructurePage.jsx'));
const PromotionPage = lazy(() => import('./pages/Classes/PromotionPage.jsx'));
const PromotionHistoryPage = lazy(() => import('./pages/Classes/PromotionHistoryPage.jsx'));
const AttendancePage = lazy(() => import('./pages/Attendance/AttendancePage.jsx'));
const AttendanceRegisterPage = lazy(() => import('./pages/Attendance/RegisterPage.jsx'));
const AttendanceReportsPage = lazy(() => import('./pages/Attendance/ReportsPage.jsx'));
const StudentAttendancePage = lazy(() => import('./pages/Attendance/StudentAttendancePage.jsx'));
const ExaminationsPage = lazy(() => import('./pages/Examinations/ExaminationsPage.jsx'));
const ExamListPage = lazy(() => import('./pages/Examinations/ExamListPage.jsx'));
const ExamFormPage = lazy(() => import('./pages/Examinations/ExamFormPage.jsx'));
const ExamDetailsPage = lazy(() => import('./pages/Examinations/ExamDetailsPage.jsx'));
const ExamTimetablePage = lazy(() => import('./pages/Examinations/TimetablePage.jsx'));
const ExamVenuesPage = lazy(() => import('./pages/Examinations/VenuesPage.jsx'));
const ExamInvigilatorsPage = lazy(() => import('./pages/Examinations/InvigilatorsPage.jsx'));
const FamilyExamsPage = lazy(() => import('./pages/Examinations/FamilyExams.jsx'));
const ResultsPage = lazy(() => import('./pages/Results/ResultsPage.jsx'));
const ReportCardsPage = lazy(() => import('./pages/ReportCards/ReportCardsPage.jsx'));
const MarksEntryPage = lazy(() => import('./pages/Results/MarksEntryPage.jsx'));
const ResultsExamsPage = lazy(() => import('./pages/Results/ResultsExamsPage.jsx'));
const ResultsExamPage = lazy(() => import('./pages/Results/ResultsExamPage.jsx'));
const ResultsTrendsPage = lazy(() => import('./pages/Results/TrendsPage.jsx'));
const StudentResultsPage = lazy(() => import('./pages/Results/StudentResultsPage.jsx'));
const GradingPage = lazy(() => import('./pages/Results/GradingPage.jsx'));
const ReportCardView = lazy(() => import('./pages/ReportCards/ReportCardView.jsx'));
const FeesPage = lazy(() => import('./pages/Fees/FeesPage.jsx'));
const FeeItemsPage = lazy(() => import('./pages/Fees/FeeItemsPage.jsx'));
const FeeStructuresPage = lazy(() => import('./pages/Fees/StructuresPage.jsx'));
const FeeStructureFormPage = lazy(() => import('./pages/Fees/StructureFormPage.jsx'));
const FeeInvoicesPage = lazy(() => import('./pages/Fees/InvoicesPage.jsx'));
const GenerateInvoicesPage = lazy(() => import('./pages/Fees/GenerateInvoicesPage.jsx'));
const ManualInvoicePage = lazy(() => import('./pages/Fees/ManualInvoicePage.jsx'));
const InvoiceView = lazy(() => import('./pages/Fees/InvoiceView.jsx'));
const RecordPaymentPage = lazy(() => import('./pages/Fees/RecordPaymentPage.jsx'));
const ReceiptsPage = lazy(() => import('./pages/Fees/ReceiptsPage.jsx'));
const ReceiptView = lazy(() => import('./pages/Fees/ReceiptView.jsx'));
const StatementsPage = lazy(() => import('./pages/Fees/StatementsPage.jsx'));
const StatementView = lazy(() => import('./pages/Fees/StatementView.jsx'));
const BalancesPage = lazy(() => import('./pages/Fees/BalancesPage.jsx'));
const FeeAdjustmentsPage = lazy(() => import('./pages/Fees/AdjustmentsPage.jsx'));
const FeeReportsPage = lazy(() => import('./pages/Fees/ReportsPage.jsx'));
const FeeSettingsPage = lazy(() => import('./pages/Fees/FeeSettingsPage.jsx'));
const NoticeBoardPage = lazy(() => import('./pages/Notices/NoticeBoardPage.jsx'));
const NoticeManagePage = lazy(() => import('./pages/Notices/NoticeManagePage.jsx'));
const NoticeFormPage = lazy(() => import('./pages/Notices/NoticeFormPage.jsx'));
const NoticeDetailsPage = lazy(() => import('./pages/Notices/NoticeDetailsPage.jsx'));
const NoticeReceiptsPage = lazy(() => import('./pages/Notices/NoticeReceiptsPage.jsx'));
const FinancePage = lazy(() => import('./pages/Finance/FinancePage.jsx'));
const TimetablePage = lazy(() => import('./pages/Timetable/TimetablePage.jsx'));
const TimetableBuilderPage = lazy(() => import('./pages/Timetable/BuilderPage.jsx'));
const ClassTimetablesPage = lazy(() => import('./pages/Timetable/ClassTimetablesPage.jsx'));
const TeacherTimetablesPage = lazy(() => import('./pages/Timetable/TeacherTimetablesPage.jsx'));
const TimetableRoomsPage = lazy(() => import('./pages/Timetable/RoomsPage.jsx'));
const TimetablePeriodsPage = lazy(() => import('./pages/Timetable/PeriodsPage.jsx'));
const NoticesPage = lazy(() => import('./pages/Notices/NoticesPage.jsx'));
const PasswordResetsPage = lazy(() => import('./pages/PasswordResets/PasswordResetsPage.jsx'));
const UserAccountsPage = lazy(() => import('./pages/UserAccounts/UserAccountsPage.jsx'));
const UserAccountDetailsPage = lazy(() => import('./pages/UserAccounts/UserAccountDetailsPage.jsx'));
const SettingsPage = lazy(() => import('./pages/Settings/SettingsPage.jsx'));
const SchoolAccountPage = lazy(() => import('./pages/Account/SchoolAccountPage.jsx'));

// The platform console is loaded only when a platform admin opens it, so
// school users never download it.
const PlatformLoginPage = lazy(() => import('./pages/Platform/PlatformLoginPage.jsx'));
const PlatformDashboardPage = lazy(() => import('./pages/Platform/PlatformDashboardPage.jsx'));
const SchoolsPage = lazy(() => import('./pages/Platform/SchoolsPage.jsx'));
const SchoolDetailPage = lazy(() => import('./pages/Platform/SchoolDetailPage.jsx'));
const RegistrationsPage = lazy(() => import('./pages/Platform/RegistrationsPage.jsx'));
const SubscriptionsPage = lazy(() => import('./pages/Platform/SubscriptionsPage.jsx'));
const PaymentsPage = lazy(() => import('./pages/Platform/PaymentsPage.jsx'));
const AdminsPage = lazy(() => import('./pages/Platform/AdminsPage.jsx'));
const PlatformSettingsPage = lazy(() => import('./pages/Platform/PlatformSettingsPage.jsx'));

// The super admin's private dashboard: unlisted, its own sign-in and session,
// fetched only when someone opens the URL. The API is what actually protects it.
const SuperAdminDashboardPage = lazy(() => import('./pages/SuperAdmin/SuperAdminDashboardPage.jsx'));

// School app: one page per module key. Paths and allowed roles come from MODULES.
/** A page inside a module: the module's role and school-access guards, optionally narrower roles. */
function ModuleRoute({ moduleKey, roles, children }) {
  const mod = MODULES.find((m) => m.key === moduleKey);
  return (
    <RoleRoute roles={roles ?? mod.roles} moduleKey={moduleKey}>
      <SchoolAccessRoute module={mod}>{children}</SchoolAccessRoute>
    </RoleRoute>
  );
}

const PAGES = {
  dashboard: DashboardPage,
  students: StudentsPage,
  staff: StaffDashboardPage,
  guardians: GuardiansPage,
  children: MyChildrenPage,
  classes: ClassesPage,
  attendance: AttendancePage,
  exams: ExaminationsPage,
  results: ResultsPage,
  'report-cards': ReportCardsPage,
  fees: FeesPage,
  'financial-reports': FinancePage,
  timetable: TimetablePage,
  notices: NoticesPage,
  'password-resets': PasswordResetsPage,
  'user-accounts': UserAccountsPage,
  settings: SettingsPage,
  subscription: SchoolAccountPage,
};

// Platform console: one page per PLATFORM_MODULES key.
const PLATFORM_PAGES = {
  'platform-dashboard': PlatformDashboardPage,
  'platform-schools': SchoolsPage,
  'platform-registrations': RegistrationsPage,
  'platform-subscriptions': SubscriptionsPage,
  'platform-payments': PaymentsPage,
  'platform-admins': AdminsPage,
  'platform-settings': PlatformSettingsPage,
};

/**
 * Two separate experiences in one web app:
 *   /platform/…  the platform owner's console (platform admins, platform token)
 *   everything else  a school's own workspace (school users, school token)
 * Neither session can open the other's pages, and the API enforces the same.
 */
export default function App() {
  return (
    <Routes>
      {/* ---------------- Super admin (unlisted) ---------------- */}
      <Route path="/superadmindashboard" element={<Suspense fallback={<LoadingSpinner block label="Loading…" />}><SuperAdminDashboardPage /></Suspense>} />

      {/* ---------------- Platform console ---------------- */}
      <Route path="/platform/login" element={<PlatformGuestRoute><Suspense fallback={<LoadingSpinner block label="Loading…" />}><PlatformLoginPage /></Suspense></PlatformGuestRoute>} />
      <Route path="/platform" element={<PlatformProtectedRoute><PlatformLayout /></PlatformProtectedRoute>}>
        {PLATFORM_MODULES.map((mod) => {
          const Page = PLATFORM_PAGES[mod.key] ?? NotFoundPage;
          const element = <PlatformRoleRoute roles={mod.roles}><Page /></PlatformRoleRoute>;
          return mod.path === '/platform'
            ? <Route key={mod.key} index element={element} />
            : <Route key={mod.key} path={mod.path} element={element} />;
        })}
        <Route
          path="/platform/schools/:id"
          element={<PlatformRoleRoute roles={PLATFORM_MODULES.find((m) => m.key === 'platform-schools').roles}><SchoolDetailPage /></PlatformRoleRoute>}
        />
        <Route path="/platform/change-password" element={<ChangePasswordPage platform />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* ---------------- School workspace ---------------- */}
      <Route path="/login" element={<GuestRoute><LoginPage /></GuestRoute>} />
      <Route path="/register" element={<GuestRoute><Suspense fallback={<LoadingSpinner block label="Loading…" />}><RegisterSchoolPage /></Suspense></GuestRoute>} />

      <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
        {MODULES.map((mod) => {
          const Page = PAGES[mod.key] ?? NotFoundPage;
          return (
            <Route
              key={mod.key}
              path={mod.path}
              element={
                <RoleRoute roles={mod.roles} moduleKey={mod.key}>
                  <SchoolAccessRoute module={mod}><Page /></SchoolAccessRoute>
                </RoleRoute>
              }
            />
          );
        })}
        {/* Students: pages below the module's list page. */}
        <Route path="/students/new" element={<ModuleRoute moduleKey="students" roles={STUDENT_MANAGE_ROLES}><StudentFormPage /></ModuleRoute>} />
        <Route path="/students/:id" element={<ModuleRoute moduleKey="students"><StudentProfilePage /></ModuleRoute>} />
        <Route path="/students/:id/edit" element={<ModuleRoute moduleKey="students" roles={STUDENT_MANAGE_ROLES}><StudentFormPage /></ModuleRoute>} />
        {/* Teachers & Staff: sections and pages below the module's overview (admins only). */}
        <Route path="/teachers/directory" element={<ModuleRoute moduleKey="staff"><StaffDirectoryPage /></ModuleRoute>} />
        <Route path="/teachers/teaching" element={<ModuleRoute moduleKey="staff"><TeachersPage /></ModuleRoute>} />
        <Route path="/teachers/support" element={<ModuleRoute moduleKey="staff"><SupportStaffPage /></ModuleRoute>} />
        <Route path="/teachers/departments" element={<ModuleRoute moduleKey="staff"><DepartmentsPage /></ModuleRoute>} />
        <Route path="/teachers/new" element={<ModuleRoute moduleKey="staff"><StaffFormPage /></ModuleRoute>} />
        <Route path="/teachers/:id" element={<ModuleRoute moduleKey="staff"><StaffProfilePage /></ModuleRoute>} />
        <Route path="/teachers/:id/edit" element={<ModuleRoute moduleKey="staff"><StaffFormPage /></ModuleRoute>} />
        {/* Parents & Guardians: admins add and edit; bursars and teachers view. */}
        <Route path="/parents/new" element={<ModuleRoute moduleKey="guardians" roles={GUARDIAN_MANAGE_ROLES}><GuardianFormPage /></ModuleRoute>} />
        <Route path="/parents/:id" element={<ModuleRoute moduleKey="guardians"><GuardianProfilePage /></ModuleRoute>} />
        <Route path="/parents/:id/edit" element={<ModuleRoute moduleKey="guardians" roles={GUARDIAN_MANAGE_ROLES}><GuardianFormPage /></ModuleRoute>} />
        {/* Classes & Subjects: admins manage; teachers view (promotion is admins only). */}
        <Route path="/classes/years" element={<ModuleRoute moduleKey="classes"><AcademicYearsPage /></ModuleRoute>} />
        <Route path="/classes/grades" element={<ModuleRoute moduleKey="classes"><GradesPage /></ModuleRoute>} />
        <Route path="/classes/list" element={<ModuleRoute moduleKey="classes"><ClassListPage /></ModuleRoute>} />
        <Route path="/classes/subjects" element={<ModuleRoute moduleKey="classes"><SubjectsPage /></ModuleRoute>} />
        <Route path="/classes/teaching" element={<ModuleRoute moduleKey="classes" roles={ACADEMIC_MANAGE_ROLES}><TeachingStructurePage /></ModuleRoute>} />
        <Route path="/classes/allocations" element={<ModuleRoute moduleKey="classes"><AllocationsPage /></ModuleRoute>} />
        <Route path="/classes/promotion" element={<ModuleRoute moduleKey="classes" roles={ACADEMIC_MANAGE_ROLES}><PromotionPage /></ModuleRoute>} />
        <Route path="/classes/promotion/history" element={<ModuleRoute moduleKey="classes" roles={ACADEMIC_MANAGE_ROLES}><PromotionHistoryPage /></ModuleRoute>} />
        <Route path="/classes/:id" element={<ModuleRoute moduleKey="classes"><ClassDetailsPage /></ModuleRoute>} />
        <Route path="/attendance/register" element={<ModuleRoute moduleKey="attendance" roles={ATTENDANCE_STAFF_ROLES}><AttendanceRegisterPage /></ModuleRoute>} />
        <Route path="/attendance/reports" element={<ModuleRoute moduleKey="attendance" roles={ATTENDANCE_STAFF_ROLES}><AttendanceReportsPage /></ModuleRoute>} />
        <Route path="/attendance/students/:id" element={<ModuleRoute moduleKey="attendance"><StudentAttendancePage /></ModuleRoute>} />
        {/* Examinations: admins manage; teachers view and prepare their subjects' papers; families use /examinations. */}
        <Route path="/examinations/list" element={<ModuleRoute moduleKey="exams" roles={EXAM_VIEW_ROLES}><ExamListPage /></ModuleRoute>} />
        <Route path="/examinations/archive" element={<ModuleRoute moduleKey="exams" roles={EXAM_VIEW_ROLES}><ExamListPage archive /></ModuleRoute>} />
        <Route path="/examinations/new" element={<ModuleRoute moduleKey="exams" roles={EXAM_MANAGE_ROLES}><ExamFormPage /></ModuleRoute>} />
        <Route path="/examinations/timetable" element={<ModuleRoute moduleKey="exams" roles={EXAM_VIEW_ROLES}><ExamTimetablePage /></ModuleRoute>} />
        <Route path="/examinations/venues" element={<ModuleRoute moduleKey="exams" roles={EXAM_VIEW_ROLES}><ExamVenuesPage /></ModuleRoute>} />
        <Route path="/examinations/invigilators" element={<ModuleRoute moduleKey="exams" roles={EXAM_VIEW_ROLES}><ExamInvigilatorsPage /></ModuleRoute>} />
        <Route path="/examinations/my-children" element={<ModuleRoute moduleKey="exams"><FamilyExamsPage /></ModuleRoute>} />
        <Route path="/examinations/:id" element={<ModuleRoute moduleKey="exams" roles={EXAM_VIEW_ROLES}><ExamDetailsPage /></ModuleRoute>} />
        <Route path="/examinations/:id/edit" element={<ModuleRoute moduleKey="exams" roles={EXAM_MANAGE_ROLES}><ExamFormPage /></ModuleRoute>} />
        {/* Results: admins and teachers (marks for their own subjects); families use /results and their children's /results/students/:id. */}
        <Route path="/results/marks" element={<ModuleRoute moduleKey="results" roles={RESULTS_VIEW_ROLES}><MarksEntryPage /></ModuleRoute>} />
        <Route path="/results/exams" element={<ModuleRoute moduleKey="results" roles={RESULTS_VIEW_ROLES}><ResultsExamsPage /></ModuleRoute>} />
        <Route path="/results/exams/:id" element={<ModuleRoute moduleKey="results" roles={RESULTS_VIEW_ROLES}><ResultsExamPage /></ModuleRoute>} />
        <Route path="/results/trends" element={<ModuleRoute moduleKey="results" roles={RESULTS_VIEW_ROLES}><ResultsTrendsPage /></ModuleRoute>} />
        <Route path="/results/grading" element={<ModuleRoute moduleKey="results" roles={RESULTS_VIEW_ROLES}><GradingPage /></ModuleRoute>} />
        <Route path="/results/students/:id" element={<ModuleRoute moduleKey="results"><StudentResultsPage /></ModuleRoute>} />
        <Route path="/report-cards/:id" element={<ModuleRoute moduleKey="report-cards"><ReportCardView /></ModuleRoute>} />
        <Route path="/fees/items" element={<ModuleRoute moduleKey="fees" roles={FEE_STAFF_ROLES}><FeeItemsPage /></ModuleRoute>} />
        <Route path="/fees/structures" element={<ModuleRoute moduleKey="fees" roles={FEE_STAFF_ROLES}><FeeStructuresPage /></ModuleRoute>} />
        <Route path="/fees/structures/new" element={<ModuleRoute moduleKey="fees" roles={FEE_STAFF_ROLES}><FeeStructureFormPage /></ModuleRoute>} />
        <Route path="/fees/structures/:id" element={<ModuleRoute moduleKey="fees" roles={FEE_STAFF_ROLES}><FeeStructureFormPage /></ModuleRoute>} />
        <Route path="/fees/invoices" element={<ModuleRoute moduleKey="fees" roles={FEE_STAFF_ROLES}><FeeInvoicesPage /></ModuleRoute>} />
        <Route path="/fees/invoices/generate" element={<ModuleRoute moduleKey="fees" roles={FEE_STAFF_ROLES}><GenerateInvoicesPage /></ModuleRoute>} />
        <Route path="/fees/invoices/new" element={<ModuleRoute moduleKey="fees" roles={FEE_STAFF_ROLES}><ManualInvoicePage /></ModuleRoute>} />
        <Route path="/fees/invoices/:id/edit" element={<ModuleRoute moduleKey="fees" roles={FEE_STAFF_ROLES}><ManualInvoicePage /></ModuleRoute>} />
        <Route path="/fees/payments/new" element={<ModuleRoute moduleKey="fees" roles={FEE_STAFF_ROLES}><RecordPaymentPage /></ModuleRoute>} />
        <Route path="/fees/receipts" element={<ModuleRoute moduleKey="fees" roles={FEE_STAFF_ROLES}><ReceiptsPage /></ModuleRoute>} />
        <Route path="/fees/statements" element={<ModuleRoute moduleKey="fees" roles={FEE_STAFF_ROLES}><StatementsPage /></ModuleRoute>} />
        <Route path="/fees/balances" element={<ModuleRoute moduleKey="fees" roles={FEE_STAFF_ROLES}><BalancesPage /></ModuleRoute>} />
        <Route path="/fees/adjustments" element={<ModuleRoute moduleKey="fees" roles={FEE_STAFF_ROLES}><FeeAdjustmentsPage /></ModuleRoute>} />
        <Route path="/fees/reports" element={<ModuleRoute moduleKey="fees" roles={FEE_STAFF_ROLES}><FeeReportsPage /></ModuleRoute>} />
        <Route path="/fees/settings" element={<ModuleRoute moduleKey="fees" roles={FEE_APPROVE_ROLES}><FeeSettingsPage /></ModuleRoute>} />
        <Route path="/fees/invoices/:id" element={<ModuleRoute moduleKey="fees"><InvoiceView /></ModuleRoute>} />
        <Route path="/fees/receipts/:id" element={<ModuleRoute moduleKey="fees"><ReceiptView /></ModuleRoute>} />
        <Route path="/fees/statements/:id" element={<ModuleRoute moduleKey="fees"><StatementView /></ModuleRoute>} />
        <Route path="/notices/board" element={<ModuleRoute moduleKey="notices"><NoticeBoardPage /></ModuleRoute>} />
        <Route path="/notices/manage" element={<ModuleRoute moduleKey="notices" roles={NOTICE_STAFF_ROLES}><NoticeManagePage /></ModuleRoute>} />
        <Route path="/notices/archived" element={<ModuleRoute moduleKey="notices" roles={NOTICE_STAFF_ROLES}><NoticeManagePage archived /></ModuleRoute>} />
        <Route path="/notices/new" element={<ModuleRoute moduleKey="notices" roles={NOTICE_STAFF_ROLES}><NoticeFormPage /></ModuleRoute>} />
        <Route path="/notices/:id" element={<ModuleRoute moduleKey="notices"><NoticeDetailsPage /></ModuleRoute>} />
        {/* User Account Management (admins): one account's details and history. */}
        <Route path="/user-accounts/:id" element={<ModuleRoute moduleKey="user-accounts"><UserAccountDetailsPage /></ModuleRoute>} />
        <Route path="/notices/:id/edit" element={<ModuleRoute moduleKey="notices" roles={NOTICE_STAFF_ROLES}><NoticeFormPage key="edit" /></ModuleRoute>} />
        <Route path="/notices/:id/receipts" element={<ModuleRoute moduleKey="notices" roles={NOTICE_STAFF_ROLES}><NoticeReceiptsPage /></ModuleRoute>} />
        <Route path="/timetable/builder" element={<ModuleRoute moduleKey="timetable" roles={TIMETABLE_MANAGE_ROLES}><TimetableBuilderPage /></ModuleRoute>} />
        <Route path="/timetable/classes" element={<ModuleRoute moduleKey="timetable" roles={TIMETABLE_VIEW_ROLES}><ClassTimetablesPage /></ModuleRoute>} />
        <Route path="/timetable/teachers" element={<ModuleRoute moduleKey="timetable" roles={TIMETABLE_MANAGE_ROLES}><TeacherTimetablesPage /></ModuleRoute>} />
        <Route path="/timetable/rooms" element={<ModuleRoute moduleKey="timetable" roles={TIMETABLE_MANAGE_ROLES}><TimetableRoomsPage /></ModuleRoute>} />
        <Route path="/timetable/periods" element={<ModuleRoute moduleKey="timetable" roles={TIMETABLE_MANAGE_ROLES}><TimetablePeriodsPage /></ModuleRoute>} />
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
