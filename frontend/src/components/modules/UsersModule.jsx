import { useState, useMemo, useEffect, useRef } from 'react';
import { useGetAllUsers, useCreateUser, useUpdateUser, useDeleteUser } from '../../hooks/useQueries';
import { authFetch, cn, hasUserRole, getUserRoleKey } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Plus, Pencil, Trash2, Camera, KeyRound, Filter, Users, Calendar, Eye, EyeOff, Upload, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { useIsMobile } from '../../hooks/use-mobile';
import { useScrollPagination } from '../../hooks/useScrollPagination';
import { SafeAvatar } from '../SafeAvatar';
import EmployeeProfileDialog from './EmployeeProfileDialog';

export default function UsersModule({ userProfile, selectedYear: propSelectedYear, onYearChange }) {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(() => {
    if (propSelectedYear) return Number(propSelectedYear);
    const saved = typeof window !== 'undefined' ? localStorage.getItem('regen_selected_year') : null;
    const parsed = saved ? parseInt(saved, 10) : currentYear;
    return !isNaN(parsed) ? parsed : currentYear;
  });

  useEffect(() => {
    if (propSelectedYear && Number(propSelectedYear) !== selectedYear) {
      setSelectedYear(Number(propSelectedYear));
    }
  }, [propSelectedYear]);

  const [yearFilterMode, setYearFilterMode] = useState('active'); // 'active' | 'specific' | 'all'
  const [selectedEmployeeForProfile, setSelectedEmployeeForProfile] = useState(null);
  const { data: users = [], isLoading } = useGetAllUsers();
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [loadingEmpId, setLoadingEmpId] = useState(false);
  const videoRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const [formData, setFormData] = useState({
    principalId: '',
    username: '',
    password: '',
    aadhaar: '',
    firstName: '',
    lastName: '',
    department: '',
    designation: '',
    salary: '',
    role: 'staff',
    avatar: '',
    joiningDate: '',
    dateOfBirth: '',
    gender: '',
    address: '',
    phone: '',
    email: '',
  });

  const [previewUrl, setPreviewUrl] = useState('');
  const [filterRole, setFilterRole] = useState('all');

  const isMobile = useIsMobile();

  // Role styling config - Emerald + Graphite
  const roleBadgeStyles = {
    param:      'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25 font-semibold',
    owner:      'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25 font-semibold',
    admin:      'bg-[#0D9488]/10 text-[#0D9488] dark:text-[#14B8A6] border-[#0D9488]/25 font-semibold',
    staff:      'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25 font-semibold',
    intern:     'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25 font-semibold',
    freelancer: 'bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/25 font-semibold',
  };
  const roleOrder = { param: 0, owner: 1, admin: 2, staff: 3, intern: 4, freelancer: 5 };
  const getRoleKey = (user) => getUserRoleKey(user);
  const getRoleBadge = (roleKey) => roleBadgeStyles[roleKey] || roleBadgeStyles.staff;

  const isAdmin = hasUserRole(userProfile, 'admin');
  const isOwner = hasUserRole(userProfile, 'owner') || hasUserRole(userProfile, 'param');
  const toIdText = (val) => (typeof val === 'string' ? val : (val?.toText ? val.toText() : String(val || '')));
  
  // Gender-aware avatar generator (mirrors backend logic)
  const getGenderAvatar = (gender, seed) => {
    const safeSeed = encodeURIComponent(String(seed || 'user').slice(0, 30));
    const g = String(gender || '').toLowerCase();
    if (g === 'male') {
      return `https://api.dicebear.com/7.x/avataaars/svg?seed=${safeSeed}&gender=male&top=shortHair,dreads,frizzle,shaggyMane,shortCurly,shortFlat,shortRound&accessories=prescription01,prescription02,kurt,round,sunglasses&facialHair=beardMedium,beardLight,beardMagestic&facialHairProbability=60`;
    }
    if (g === 'female') {
      return `https://api.dicebear.com/7.x/avataaars/svg?seed=${safeSeed}&gender=female&top=longHair,bigHair,bun,curly,curvy,dreads,frida,fro,froAndBand,miaWallace,shavedSides,straight01,straight02,straightAndStrand&facialHairProbability=0`;
    }
    return `https://api.dicebear.com/7.x/avataaars/svg?seed=${safeSeed}`;
  };

  const getAvatarFallback = (user) => getGenderAvatar(user?.gender, user?.username || user?.name || 'user');

  // Access Control: Only Admin and Owner can access
  if (!isAdmin && !isOwner) {
    return (
      <Card>
        <CardContent className="py-8">
          <p className="text-center text-muted-foreground">You don't have permission to access this module.</p>
        </CardContent>
      </Card>
    );
  }

  // Helper to extract joining/creation year
  const getEmployeeYear = (u) => {
    if (!u) return null;
    if (u.joiningDate) {
      const d = new Date(u.joiningDate);
      if (!isNaN(d.getTime())) return d.getFullYear();
    }
    if (u.createdAt) {
      const d = new Date(u.createdAt);
      if (!isNaN(d.getTime())) return d.getFullYear();
    }
    return null;
  };

  // Filter users by year based on yearFilterMode
  const usersForYear = useMemo(() => {
    if (yearFilterMode === 'all') return users;
    return users.filter(user => {
      const y = getEmployeeYear(user);
      if (y === null) return true;
      if (yearFilterMode === 'active') return y <= selectedYear;
      return y === selectedYear; // 'specific'
    });
  }, [users, selectedYear, yearFilterMode]);

  // Filter users based on access + active role filter, then sort
  const visibleUsers = useMemo(() => {
    return usersForYear
      .filter(user => {
        if (isAdmin) return true;
        if (isOwner) return ['staff','intern','freelancer','admin','owner','param'].some(r => hasUserRole(user, r));
        return false;
      })
      .filter(user => filterRole === 'all' || getRoleKey(user) === filterRole)
      .sort((a, b) => {
        const ra = roleOrder[getRoleKey(a)] ?? 99;
        const rb = roleOrder[getRoleKey(b)] ?? 99;
        if (ra !== rb) return ra - rb;
        return (a.name || a.username || '').localeCompare(b.name || b.username || '');
      });
  }, [usersForYear, isAdmin, isOwner, filterRole]);

  // Lazy loading pagination: load more on scroll down with sentinel
  const {
    displayedItems = [],
    hasMore: hasMoreUsers,
    handleScroll: handleUsersScroll,
    loadMore: loadMoreUsers,
    containerRef: usersContainerRef,
    sentinelRef: usersSentinelRef,
    totalCount: totalUsersCount
  } = useScrollPagination(visibleUsers, 8, [filterRole, yearFilterMode, selectedYear]);
  const paginatedUsers = Array.isArray(displayedItems) ? displayedItems : [];

  // Count users per role for filter badges based on current year view
  const roleCounts = useMemo(() => {
    return usersForYear.reduce((acc, user) => {
      if (isAdmin || (isOwner && ['staff','intern','freelancer','admin','owner','param'].some(r => hasUserRole(user, r)))) {
        const rk = getRoleKey(user);
        acc[rk] = (acc[rk] || 0) + 1;
        acc.all = (acc.all || 0) + 1;
      }
      return acc;
    }, { all: 0 });
  }, [usersForYear, isAdmin, isOwner]);

  const yearStats = useMemo(() => {
    const specificCount = users.filter(u => getEmployeeYear(u) === selectedYear).length;
    const activeCount = users.filter(u => (getEmployeeYear(u) || selectedYear) <= selectedYear).length;
    const allCount = users.length;
    return { specificCount, activeCount, allCount };
  }, [users, selectedYear]);

  const filterOptions = [
    { value: 'all', label: 'All' },
    { value: 'owner', label: 'Owner' },
    { value: 'admin', label: 'Admin' },
    { value: 'staff', label: 'Staff' },
    { value: 'intern', label: 'Intern' },
    { value: 'freelancer', label: 'Freelancer' },
  ].filter(opt => opt.value === 'all' || (roleCounts[opt.value] || 0) > 0);

  // Role Options (only valid employee roles; Company Admin / Owner excluded)
  const roleOptions = [
    { value: 'staff', label: 'Staff' },
    { value: 'intern', label: 'Intern' },
    { value: 'freelancer', label: 'Freelancer' },
  ];

  const computeAge = (dateOfBirth) => {
    if (!dateOfBirth) return null;
    const s = String(dateOfBirth).trim();
    const dob = new Date(s.includes('T') ? s : `${s}T00:00:00`);
    if (Number.isNaN(dob.getTime())) return null;
    const now = new Date();
    let age = now.getFullYear() - dob.getFullYear();
    const m = now.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age -= 1;
    return age >= 0 ? age : 0;
  };

  const formatSalary = (val) => {
    if (!val && val !== 0) return '--';
    const num = Number(String(val).replace(/[^0-9.-]+/g, ''));
    if (isNaN(num)) return `₹${val}`;
    return `₹${num.toLocaleString('en-IN')}`;
  };

  const formatDisplayDate = (dStr) => {
    if (!dStr) return '--';
    try {
      const d = new Date(dStr + (dStr.includes('T') ? '' : 'T00:00:00'));
      if (isNaN(d.getTime())) return dStr;
      return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return dStr;
    }
  };

  // Aadhaar helpers
  const formatAadhaar = (value) => {
    const digits = value.replace(/\D/g, '').slice(0, 12);
    return digits.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
  };
  const isValidAadhaar = (value) => {
    const digits = value.replace(/\D/g, '');
    return digits.length === 12 && !/^[01]/.test(digits);
  };

  const normalizeDateForInput = (value) => {
    if (!value) return '';
    const s = String(value).trim();
    if (!s) return '';
    const isoMatch = s.match(/^(\d{4})\D(\d{2})\D(\d{2})/);
    if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    const dmyMatch = s.match(/^(\d{2})\D(\d{2})\D(\d{4})$/);
    if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    return '';
  };

  const handleGenerateResetLink = async (user) => {
    try {
      const confirmed = window.confirm(`Reset password for "${user.name || user.username}" to default (1234)?`);
      if (!confirmed) return;
      const adminId = userProfile.username || localStorage.getItem('current_user') || toIdText(userProfile.id || userProfile.userId);
      const targetIdentifier = toIdText(user.userId || user.id || user.username);
      const res = await authFetch('/api/auth/admin-reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetIdentifier })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: 'Failed to reset password' }));
        throw new Error(err.message || 'Failed to reset password');
      }
      const data = await res.json();
      toast.success(data.message || 'Password reset successfully');
    } catch (e) {
      toast.error(e.message || 'Failed to reset password');
    }
  };

  const fetchNextEmpId = async () => {
    setLoadingEmpId(true);
    try {
      const res = await authFetch('/api/users/next-emp-id');
      if (res.ok) {
        const data = await res.json();
        if (data?.empId) {
          setFormData((prev) => ({ ...prev, principalId: data.empId }));
        }
      }
    } catch {
      // Backend will still auto-generate on submit if needed
    } finally {
      setLoadingEmpId(false);
    }
  };

  const handleOpenDialog = (user) => {
    if (user) {
      setEditingUser(user);
      const fullName = user.name || `${user.firstName || ''} ${user.lastName || ''}`.trim();
      const [fn, ...rest] = (fullName || '').split(' ');
      const ln = rest.join(' ');
      setFormData({
        principalId: user.userId?.toText ? user.userId.toText() : (user.userId ? String(user.userId) : (user.id?.toText ? user.id.toText() : String(user.id))),
        username: user.username,
        password: '',
        aadhaar: user.aadhaar || '',
        firstName: fn || '',
        lastName: ln || '',
        department: user.department || '',
        designation: user.designation || '',
        salary: user.salary?.toString() || '',
        role: typeof user.role === 'string' ? user.role : Object.keys(user.role)[0],
        avatar: user.avatar || '',
        joiningDate: normalizeDateForInput(user.joiningDate),
        dateOfBirth: normalizeDateForInput(user.dateOfBirth),
        gender: user.gender || '',
        address: user.address || '',
        phone: user.phone || '',
        email: user.email || '',
      });
      setPreviewUrl(user.avatar || '');
    } else {
      setEditingUser(null);
      setFormData({
        principalId: '',
        username: '',
        password: '',
        aadhaar: '',
        firstName: '',
        lastName: '',
        department: '',
        designation: '',
        salary: '',
        role: 'staff',
        avatar: '',
        joiningDate: '',
        dateOfBirth: '',
        gender: '',
        address: '',
        phone: '',
        email: '',
      });
      setPreviewUrl(''); // will show Camera icon until gender selected
      fetchNextEmpId();
    }
    setIsDialogOpen(true);
  };

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 4 * 1024 * 1024) {
        toast.error('Image size should be less than 4MB');
        return;
      }

      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result;
        setFormData(prev => ({ ...prev, avatar: result }));
        setPreviewUrl(result);
      };
      reader.readAsDataURL(file);
    }
  };

  const stopCameraStream = () => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const openCameraCapture = async () => {
    setCameraError('');
    setCameraOpen(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera is not supported in this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
        audio: false,
      });
      cameraStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      setCameraError(err?.message || 'Unable to access camera. Please allow camera permissions.');
    }
  };

  const captureCameraPhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      toast.error('Camera feed not ready yet');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    setFormData((prev) => ({ ...prev, avatar: dataUrl }));
    setPreviewUrl(dataUrl);
    stopCameraStream();
    setCameraOpen(false);
    toast.success('Photo captured and attached');
  };

  useEffect(() => {
    if (!cameraOpen) stopCameraStream();
    return () => stopCameraStream();
  }, [cameraOpen]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!editingUser && formData.principalId.trim()) {
      const trimmed = formData.principalId.trim();
      // Format validation: 3 letters, hyphen, numbers (e.g., KRI-001)
      if (!/^[A-Za-z]{3}-\d+$/.test(trimmed)) {
        toast.error('Staff ID must be in format ABC-001 (3 letters, hyphen, numbers)');
        return;
      }
    }

    // Profile picture validation (mandatory)
    if (!formData.avatar) {
      toast.error('Profile picture is mandatory. Please upload an image.');
      return;
    }

    if (!editingUser && (!formData.password || formData.password.trim().length < 6)) {
      toast.error('Please enter an initial password (minimum 6 characters)');
      return;
    }

    // Aadhaar validation (mandatory)
    const aadhaarDigits = formData.aadhaar.replace(/\D/g, '');
    if (!aadhaarDigits || aadhaarDigits.length !== 12) {
      toast.error('Please enter a valid 12-digit Aadhaar number');
      return;
    }
    if (/^[01]/.test(aadhaarDigits)) {
      toast.error('Aadhaar number cannot start with 0 or 1');
      return;
    }

    // Contact Number validation (mandatory)
    const cleanPhone = (formData.phone || '').trim().replace(/[\s-]/g, '');
    if (!cleanPhone || !/^\+?[0-9]{10,14}$/.test(cleanPhone)) {
      toast.error('Please enter a valid Contact Number (10-14 digits)');
      return;
    }

    // Helper to create a fake principal object for custom IDs
    const createPrincipalFromInput = (input) => {
      const trimmed = input.trim();
      return {
        toText: () => trimmed,
        _isPrincipal: false
      };
    };

    try {
      const user = {
        userId: editingUser
          ? (editingUser.userId || editingUser.id)
          : (formData.principalId.trim() ? createPrincipalFromInput(formData.principalId) : undefined),
        ...(!editingUser ? { autoGenerateId: true } : {}),
        ...(editingUser && formData.username?.trim() ? { username: formData.username.trim() } : {}),
        password: formData.password || undefined,
        aadhaar: aadhaarDigits,
        firstName: formData.firstName,
        lastName: formData.lastName,
        name: `${formData.firstName.trim()} ${formData.lastName.trim()}`.trim(),
        department: formData.department,
        designation: formData.designation,
        salary: formData.salary ? formData.salary.toString() : undefined,
        role: { [formData.role]: null },
        avatar: formData.avatar,
        joiningDate: formData.joiningDate || undefined,
        dateOfBirth: formData.dateOfBirth || undefined,
        age: formData.dateOfBirth ? computeAge(formData.dateOfBirth) : undefined,
        gender: formData.gender || undefined,
        address: formData.address || undefined,
        phone: cleanPhone,
        email: formData.email ? formData.email.trim().toLowerCase() : undefined,
      };

      if (editingUser) {
        await updateUser.mutateAsync(user);
        toast.success('User updated successfully');
      } else {
        await createUser.mutateAsync(user);
        toast.success('User created successfully');
      }

      setIsDialogOpen(false);
    } catch (error) {
      toast.error('Failed to save user');
      console.error(error);
    }
  };

  const [removeTarget, setRemoveTarget] = useState(null);
  const [removeReasonPreset, setRemoveReasonPreset] = useState('Employment terminated');
  const [removeCustomReason, setRemoveCustomReason] = useState('');

  const handleOpenRemoveDialog = (targetUser) => {
    setRemoveTarget(targetUser);
    setRemoveReasonPreset('Employment terminated');
    setRemoveCustomReason('');
  };

  const handleConfirmRemove = async () => {
    if (!removeTarget) return;
    const finalReason =
      removeReasonPreset === 'Other administrative reason'
        ? removeCustomReason.trim()
        : removeCustomReason.trim() || removeReasonPreset;
    if (finalReason.length < 3) {
      toast.error('Please enter a valid removal reason (minimum 3 characters).');
      return;
    }
    try {
      const uid = toIdText(removeTarget.userId || removeTarget.id);
      await deleteUser.mutateAsync({ id: uid, reason: finalReason });
      toast.success(`Removed "${removeTarget.name || uid}" successfully`);
      setRemoveTarget(null);
    } catch (error) {
      toast.error(error?.message || 'Failed to remove employee');
      console.error(error);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Staff Management Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#DFE8EC] dark:border-[#2A3D48]">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#0D9488]/10 text-[#0D9488] dark:text-[#14B8A6] flex items-center justify-center shrink-0 shadow-2xs">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#172B3A] dark:text-[#E8F0F4] leading-snug">
                {isOwner ? 'Staff & Employee Management' : 'User Management'}
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-[#0D9488]/10 text-[#0D9488] dark:text-[#14B8A6] border border-[#0D9488]/20 shrink-0">
                <Calendar className="w-3.5 h-3.5" />
                Year: {selectedYear}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#A6B5C0] mt-0.5 font-normal">
              Showing workforce details and records for year {selectedYear} (Staff, Interns, Freelancers)
            </p>
          </div>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button 
              onClick={() => handleOpenDialog()} 
              className="bg-[#0D9488] hover:bg-[#0F766E] text-white font-medium text-xs sm:text-sm rounded-xl px-4 h-9 sm:h-10 shadow-xs transition-all flex items-center justify-center gap-2 w-full sm:w-auto shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>{isOwner ? 'Add Employee' : 'Add User'}</span>
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90dvh] w-[95vw] max-w-xl overflow-y-auto md:max-w-2xl border border-[#DFE8EC] dark:border-[#2A3D48] bg-white dark:bg-[#15232D] text-foreground rounded-2xl shadow-xl p-5 sm:p-6">
            <DialogHeader>
              <DialogTitle className="text-base md:text-lg font-medium text-[#172B3A] dark:text-[#E8F0F4]">
                {editingUser ? (isOwner ? 'Edit Employee' : 'Edit User Profile') : (isOwner ? 'Add New Employee' : 'Add New User')}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex flex-col items-center gap-3 rounded-xl border border-[#DFE8EC] dark:border-[#2A3D48] bg-[#F8FAFB] dark:bg-[#101D26]/60 p-4">
                <div className="relative flex justify-center">
                  <div
                    className={`h-20 w-20 md:h-24 md:w-24 rounded-full overflow-hidden flex items-center justify-center transition-all ${
                      previewUrl && previewUrl.trim()
                        ? 'border-2 border-[#0D9488] shadow-sm bg-white dark:bg-[#15232D]'
                        : 'border-2 border-dashed border-[#0D9488]/45 bg-[#ECFDF5]/70 dark:bg-[#0D9488]/10'
                    }`}
                  >
                    {previewUrl && previewUrl.trim() ? (
                      <img
                        src={previewUrl}
                        alt=""
                        onError={() => setPreviewUrl('')}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <UserRound className="h-10 w-10 text-[#0D9488]/70" strokeWidth={1.6} />
                    )}
                  </div>
                  <Input
                    id="avatar-upload"
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageUpload}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Label
                    htmlFor="avatar-upload"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D5E2E8] dark:border-[#2A3D48] bg-white dark:bg-[#15232D] hover:bg-[#F1F5F8] dark:hover:bg-[#1C2F3B] text-xs font-medium cursor-pointer transition-colors"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#0D9488]" />
                    <span>Choose from Gallery</span>
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={openCameraCapture}
                    className="h-8 px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 border-[#D5E2E8] dark:border-[#2A3D48]"
                  >
                    <Camera className="h-3.5 w-3.5 text-[#0D9488]" />
                    <span>Take Photo with Camera</span>
                  </Button>
                </div>
                <span className="text-xs font-medium text-muted-foreground text-center">
                  Profile Photo <span className="text-destructive">*</span>
                </span>
              </div>
              {!editingUser && (
                <div className="space-y-2">
                  <Label htmlFor="principalId">Staff ID (Auto-generated) *</Label>
                  <Input
                    id="principalId"
                    tabIndex={1}
                    value={formData.principalId}
                    readOnly
                    className="bg-muted/60 font-mono font-semibold cursor-not-allowed"
                    placeholder={loadingEmpId ? 'Generating ID...' : 'Auto-generated (e.g., KRI-001)'}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Uniquely generated from your company name
                  </p>
                </div>
              )}
              {/* Aadhaar — mandatory, placed before name fields */}
              <div className="space-y-2">
                <Label htmlFor="aadhaar">Aadhaar Number *</Label>
                <Input
                  id="aadhaar"
                  tabIndex={2}
                  value={formData.aadhaar}
                  onChange={(e) => {
                    const formatted = formatAadhaar(e.target.value);
                    setFormData({ ...formData, aadhaar: formatted });
                  }}
                  placeholder="XXXX XXXX XXXX"
                  maxLength={14}
                  required
                  className={formData.aadhaar && !isValidAadhaar(formData.aadhaar) ? 'border-destructive focus-visible:ring-destructive' : ''}
                />
                {formData.aadhaar && !isValidAadhaar(formData.aadhaar) && (
                  <p className="text-xs text-destructive">Enter a valid 12-digit Aadhaar number (cannot start with 0 or 1)</p>
                )}
                {isValidAadhaar(formData.aadhaar) && (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400">✓ Valid Aadhaar format — fill the details below from the Aadhaar card</p>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {editingUser && (
                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor="username">Username</Label>
                    <Input
                      id="username"
                      tabIndex={3}
                      value={formData.username}
                      onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                      disabled
                    />
                  </div>
                )}
                {!editingUser && (
                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor="password">Password <span className="text-red-500">*</span></Label>
                    <div className="relative">
                      <Input
                        id="password"
                        tabIndex={4}
                        type={showPassword ? 'text' : 'password'}
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        placeholder="Enter initial password (min 6 characters)"
                        minLength={6}
                        required
                        className="pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <p className="text-xs text-muted-foreground">Enter an initial password (minimum 6 characters).</p>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="firstName">First Name *</Label>
                  <Input
                    id="firstName"
                    tabIndex={5}
                    value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Last Name *</Label>
                  <Input
                    id="lastName"
                    tabIndex={6}
                    value={formData.lastName}
                    onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="department">Department <span className="text-red-500">*</span></Label>
                  <Input
                    id="department"
                    tabIndex={7}
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="designation">Designation <span className="text-red-500">*</span></Label>
                  <Input
                    id="designation"
                    tabIndex={8}
                    value={formData.designation}
                    onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="dateOfBirth">Date of Birth *</Label>
                    {formData.dateOfBirth && computeAge(formData.dateOfBirth) !== null && (
                      <span className="text-xs font-semibold text-[#0D9488] dark:text-[#14B8A6] bg-[#0D9488]/10 px-2 py-0.5 rounded-md">
                        Age: {computeAge(formData.dateOfBirth)} yrs
                      </span>
                    )}
                  </div>
                  <Input
                    id="dateOfBirth"
                    tabIndex={9}
                    type="date"
                    value={formData.dateOfBirth}
                    onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="joiningDate">Joining Date <span className="text-red-500">*</span></Label>
                  <Input
                    id="joiningDate"
                    tabIndex={10}
                    type="date"
                    value={formData.joiningDate}
                    onChange={(e) => setFormData({ ...formData, joiningDate: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="gender">Gender *</Label>
                  <Select
                    value={formData.gender}
                    onValueChange={(value) => {
                      setFormData({ ...formData, gender: value });
                      // Auto-update avatar preview if no custom avatar is uploaded
                      if (!formData.avatar) {
                        const seed = formData.principalId || formData.username || 'user';
                        setPreviewUrl(getGenderAvatar(value, seed));
                      }
                    }}
                  >
                    <SelectTrigger tabIndex={11}>
                      <SelectValue placeholder="Select Gender" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Male">Male</SelectItem>
                      <SelectItem value="Female">Female</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Contact Number *</Label>
                  <Input
                    id="phone"
                    tabIndex={12}
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="e.g. +91 98765 43210"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Employee Email *</Label>
                  <Input
                    id="email"
                    tabIndex={12}
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="employee@company.com"
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="address">Communication Address *</Label>
                  <Textarea
                    id="address"
                    tabIndex={13}
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder="Enter full address as per Aadhaar..."
                    className="min-h-[80px]"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="role">Role Permission <span className="text-red-500">*</span></Label>
                  <Select
                    value={formData.role}
                    onValueChange={(value) => setFormData({ ...formData, role: value })}
                  >
                    <SelectTrigger tabIndex={14}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {roleOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="salary">Base Salary <span className="text-red-500">*</span></Label>
                  <Input
                    id="salary"
                    tabIndex={15}
                    type="number"
                    value={formData.salary}
                    onChange={(e) => setFormData({ ...formData, salary: e.target.value })}
                    required
                  />
                </div>
              </div>
              <Button type="submit" tabIndex={16} className="w-full bg-primary hover:bg-[#0F766E] text-white font-semibold rounded-xl h-11 transition-all shadow-sm" disabled={createUser.isPending || updateUser.isPending}>
                {(createUser.isPending || updateUser.isPending) ? 'Saving...' : 'Save User Profile'}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* 2. Year Filter Mode Toggle & Role Filter Chips */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[#F8FAFC] dark:bg-[#15232D]/60 p-3 rounded-xl border border-[#DFE8EC] dark:border-[#2A3D48]">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B] dark:text-[#A6B5C0] mr-1">
            <Calendar className="h-3.5 w-3.5 text-[#0D9488] dark:text-[#14B8A6]" />
            <span>Year View:</span>
          </div>
          <div className="inline-flex rounded-lg border border-[#DFE8EC] dark:border-[#2A3D48] p-0.5 bg-white dark:bg-[#1D303B]">
            <button
              type="button"
              onClick={() => setYearFilterMode('specific')}
              className={cn(
                "px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer",
                yearFilterMode === 'specific'
                  ? "bg-[#0D9488] text-white shadow-xs"
                  : "text-[#64748B] dark:text-[#A6B5C0] hover:text-[#172B3A] dark:hover:text-[#E8F0F4]"
              )}
            >
              Joined in {selectedYear} ({yearStats.specificCount})
            </button>
            <button
              type="button"
              onClick={() => setYearFilterMode('active')}
              className={cn(
                "px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer",
                yearFilterMode === 'active'
                  ? "bg-[#0D9488] text-white shadow-xs"
                  : "text-[#64748B] dark:text-[#A6B5C0] hover:text-[#172B3A] dark:hover:text-[#E8F0F4]"
              )}
            >
              Active in {selectedYear} ({yearStats.activeCount})
            </button>
            <button
              type="button"
              onClick={() => setYearFilterMode('all')}
              className={cn(
                "px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer",
                yearFilterMode === 'all'
                  ? "bg-[#0D9488] text-white shadow-xs"
                  : "text-[#64748B] dark:text-[#A6B5C0] hover:text-[#172B3A] dark:hover:text-[#E8F0F4]"
              )}
            >
              All Years ({yearStats.allCount})
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B] dark:text-[#A6B5C0]">
            <Filter className="h-3.5 w-3.5 text-[#0D9488] dark:text-[#14B8A6]" />
            <span>Role:</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
          {filterOptions.map(opt => {
            const active = filterRole === opt.value;
            return (
              <button
                key={opt.value}
                onClick={() => setFilterRole(opt.value)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-medium border transition-all cursor-pointer",
                  active
                    ? "bg-[#0D9488] text-white border-[#0D9488] shadow-xs font-semibold"
                    : "bg-white dark:bg-[#15232D] border-[#DFE8EC] dark:border-[#2A3D48] text-[#64748B] dark:text-[#A6B5C0] hover:text-[#172B3A] dark:hover:text-[#E8F0F4] hover:bg-[#F4F8FA] dark:hover:bg-[#1D303B]"
                )}
              >
                <span>{opt.label}</span>
                <span className={cn(
                  "text-[10px] rounded-full px-1.5 py-0.2 font-semibold",
                  active 
                    ? "bg-white/20 text-white" 
                    : "bg-[#F4F8FA] dark:bg-[#1D303B] text-[#64748B] dark:text-[#A6B5C0] border border-[#DFE8EC]/80 dark:border-[#2A3D48]/80"
                )}>
                  {roleCounts[opt.value] || 0}
                </span>
              </button>
            );
          })}
          </div>
        </div>
      </div>

      {/* 3. Staff Roster Table */}
      <Card className="border border-[#DFE8EC] dark:border-[#2A3D48] bg-white dark:bg-[#15232D] text-foreground rounded-2xl shadow-xs overflow-hidden">
        <CardHeader className="border-b border-[#DFE8EC] dark:border-[#2A3D48] bg-white dark:bg-[#15232D] px-6 py-4 flex flex-row items-center justify-between">
          <CardTitle className="text-base font-medium flex items-center gap-2.5 text-[#172B3A] dark:text-[#E8F0F4]">
            <span>{isOwner ? 'Staff & Team Roster' : 'All Registered Users'}</span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#0D9488]/10 text-[#0D9488] dark:text-[#14B8A6]">
              {totalUsersCount} found for {yearFilterMode === 'all' ? 'all years' : selectedYear}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="py-12 text-center text-xs text-[#64748B] dark:text-[#A6B5C0]">
              Loading staff records...
            </div>
          ) : visibleUsers.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#64748B] dark:text-[#A6B5C0] space-y-1">
              <p className="font-semibold text-foreground text-sm">No team members found</p>
              <p>There are no staff matching this filter.</p>
            </div>
          ) : (
            <>
              {/* Mobile Cards View with 6 per page lazy scroll */}
              <div 
                className="p-4 space-y-3 md:hidden max-h-[520px] overflow-y-auto"
                onScroll={handleUsersScroll}
              >
                {paginatedUsers.map((user) => {
                  const uid = user.userId?.toText ? user.userId.toText() : String(user.userId || user.id);
                  const name = user.name || `${user.firstName || ''} ${user.lastName || ''}`.trim();
                  return (
                    <div key={uid} className="border border-[#DFE8EC] dark:border-[#2A3D48] bg-[#F4F8FA]/50 dark:bg-[#1D303B]/50 rounded-xl p-4 shadow-xs">
                      <div className="flex items-start gap-3">
                        <SafeAvatar
                          src={user.avatar}
                          name={name}
                          username={user.username}
                          gender={user.gender}
                          className="h-10 w-10 border border-[#DFE8EC] dark:border-[#2A3D48]"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold leading-tight truncate text-[#172B3A] dark:text-[#E8F0F4]">{name || '--'}</p>
                              <p className="text-xs text-[#64748B] dark:text-[#A6B5C0] truncate font-mono">@{user.username}</p>
                            </div>
                            <span className={cn("rounded-md border px-2 py-0.5 text-[11px] capitalize", getRoleBadge(getRoleKey(user)))}>
                              {getRoleKey(user)}
                            </span>
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-[#64748B] dark:text-[#A6B5C0]">
                            <div>
                              <span className="block text-[10px] uppercase font-semibold tracking-wider">Department</span>
                              <span className="text-[#172B3A] dark:text-[#E8F0F4] font-medium">{user.department || '--'}</span>
                            </div>
                            <div>
                              <span className="block text-[10px] uppercase font-semibold tracking-wider">Designation</span>
                              <span className="text-[#172B3A] dark:text-[#E8F0F4] font-medium">{user.designation || '--'}</span>
                            </div>
                            <div>
                              <span className="block text-[10px] uppercase font-semibold tracking-wider">Joining Date</span>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[#172B3A] dark:text-[#E8F0F4] font-medium">{formatDisplayDate(user.joiningDate || user.createdAt)}</span>
                                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#0D9488]/10 text-[#0D9488] dark:text-[#14B8A6] border border-[#0D9488]/20">
                                  {getEmployeeYear(user) || '--'}
                                </span>
                              </div>
                            </div>
                            <div>
                              <span className="block text-[10px] uppercase font-semibold tracking-wider">Salary</span>
                              <span className="text-[#172B3A] dark:text-[#E8F0F4] font-medium">{formatSalary(user.salary)}</span>
                            </div>
                          </div>
                          <div className="mt-3 flex items-center justify-end gap-1.5 border-t border-[#DFE8EC] dark:border-[#2A3D48] pt-2.5">
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              onClick={() => setSelectedEmployeeForProfile(user)} 
                              title="View Employee Profile" 
                              aria-label="View Employee Profile"
                              className="h-8 w-8 text-[#64748B] hover:text-[#0D9488] dark:hover:text-[#14B8A6] hover:bg-[#0D9488]/10 rounded-lg"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              onClick={() => handleGenerateResetLink(user)} 
                              title="Reset Password" 
                              aria-label="Reset Password"
                              className="h-8 w-8 text-[#64748B] hover:text-[#0D9488] dark:hover:text-[#14B8A6] hover:bg-[#0D9488]/10 rounded-lg"
                            >
                              <KeyRound className="h-4 w-4" />
                            </Button>
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              onClick={() => handleOpenDialog(user)} 
                              title="Edit Profile"
                              aria-label="Edit Profile"
                              className="h-8 w-8 text-[#64748B] hover:text-[#0D9488] dark:hover:text-[#14B8A6] hover:bg-[#0D9488]/10 rounded-lg"
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              onClick={() => handleOpenRemoveDialog(user)} 
                              title="Remove Employee"
                              aria-label="Remove Employee"
                              className="h-8 w-8 text-[#64748B] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 rounded-lg"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {hasMoreUsers && (
                  <div className="p-3 border-t border-[#DFE8EC] dark:border-[#2A3D48] bg-muted/20 flex flex-col sm:flex-row items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      Showing {paginatedUsers.length} of {totalUsersCount} staff records
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={loadMoreUsers}
                      className="h-8 text-xs font-semibold px-3 rounded-lg border-primary/30 text-primary hover:bg-primary/10 transition-colors w-full sm:w-auto"
                    >
                      Load More ({totalUsersCount - paginatedUsers.length} remaining)
                    </Button>
                  </div>
                )}
              </div>

              {/* Desktop Table View with lazy scroll & auto sentinel */}
              <div 
                ref={usersContainerRef}
                className="hidden md:block max-h-[520px] overflow-y-auto"
                onScroll={handleUsersScroll}
              >
                <Table>
                  <TableHeader className="bg-[#F8FAFC] dark:bg-[#15232D] border-b border-[#DFE8EC] dark:border-[#2A3D48] sticky top-0 z-10 shadow-xs">
                    <TableRow className="border-[#DFE8EC] dark:border-[#2A3D48]">
                      <TableHead className="py-3.5 pl-6 font-semibold text-[11px] uppercase tracking-wider text-[#64748B] dark:text-[#A6B5C0] w-12">Avatar</TableHead>
                      <TableHead className="py-3.5 font-semibold text-[11px] uppercase tracking-wider text-[#64748B] dark:text-[#A6B5C0]">Name</TableHead>
                      <TableHead className="py-3.5 font-semibold text-[11px] uppercase tracking-wider text-[#64748B] dark:text-[#A6B5C0]">Username</TableHead>
                      <TableHead className="py-3.5 font-semibold text-[11px] uppercase tracking-wider text-[#64748B] dark:text-[#A6B5C0]">Department</TableHead>
                      <TableHead className="py-3.5 font-semibold text-[11px] uppercase tracking-wider text-[#64748B] dark:text-[#A6B5C0]">Designation</TableHead>
                      <TableHead className="py-3.5 font-semibold text-[11px] uppercase tracking-wider text-[#64748B] dark:text-[#A6B5C0]">Joining Date</TableHead>
                      <TableHead className="py-3.5 font-semibold text-[11px] uppercase tracking-wider text-[#64748B] dark:text-[#A6B5C0]">Date of Birth</TableHead>
                      <TableHead className="py-3.5 font-semibold text-[11px] uppercase tracking-wider text-[#64748B] dark:text-[#A6B5C0]">Age</TableHead>
                      <TableHead className="py-3.5 font-semibold text-[11px] uppercase tracking-wider text-[#64748B] dark:text-[#A6B5C0]">Role</TableHead>
                      <TableHead className="py-3.5 font-semibold text-[11px] uppercase tracking-wider text-[#64748B] dark:text-[#A6B5C0]">Salary</TableHead>
                      <TableHead className="py-3.5 pr-6 text-right font-semibold text-[11px] uppercase tracking-wider text-[#64748B] dark:text-[#A6B5C0]">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-[#DFE8EC]/70 dark:divide-[#2A3D48]/70">
                    {paginatedUsers.map((user) => (
                      <TableRow 
                        key={(user.userId?.toText ? user.userId.toText() : String(user.userId || user.id))} 
                        className="hover:bg-teal-500/[0.04] dark:hover:bg-teal-400/[0.06] transition-colors"
                      >
                        <TableCell className="pl-6 py-3.5">
                          <SafeAvatar
                            src={user.avatar}
                            name={user.name || `${user.firstName || ''} ${user.lastName || ''}`}
                            username={user.username}
                            gender={user.gender}
                            className="h-8 w-8 border border-[#DFE8EC] dark:border-[#2A3D48]"
                          />
                        </TableCell>
                        <TableCell className="font-medium text-xs sm:text-sm text-[#172B3A] dark:text-[#E8F0F4] py-3.5">
                          {user.name || `${user.firstName || ''} ${user.lastName || ''}`}
                        </TableCell>
                        <TableCell className="text-[#64748B] dark:text-[#A6B5C0] py-3.5 text-xs font-mono">
                          @{user.username}
                        </TableCell>
                        <TableCell className="text-[#172B3A] dark:text-[#E8F0F4] py-3.5 text-xs">
                          {user.department || '--'}
                        </TableCell>
                        <TableCell className="text-[#64748B] dark:text-[#A6B5C0] py-3.5 text-xs">
                          {user.designation || '--'}
                        </TableCell>
                        <TableCell className="text-[#172B3A] dark:text-[#E8F0F4] py-3.5 text-xs">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-medium">{formatDisplayDate(user.joiningDate || user.createdAt)}</span>
                            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#0D9488]/10 text-[#0D9488] dark:text-[#14B8A6] border border-[#0D9488]/20">
                              {getEmployeeYear(user) || '--'}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-[#64748B] dark:text-[#A6B5C0] py-3.5 text-xs">
                          {formatDisplayDate(user.dateOfBirth)}
                        </TableCell>
                        <TableCell className="text-[#172B3A] dark:text-[#E8F0F4] py-3.5 text-xs">
                          {(user.dateOfBirth ? computeAge(user.dateOfBirth) : user.age) ?? '--'}
                        </TableCell>
                        <TableCell className="py-3.5">
                          <span className={cn("inline-flex rounded-md border px-2.5 py-0.5 text-[11px] capitalize", getRoleBadge(getRoleKey(user)))}>
                            {getRoleKey(user)}
                          </span>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-[#172B3A] dark:text-[#E8F0F4] py-3.5 font-medium">
                          {formatSalary(user.salary)}
                        </TableCell>
                        <TableCell className="text-right pr-6 py-3.5">
                          <div className="flex justify-end items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setSelectedEmployeeForProfile(user)}
                              title="View Employee Profile"
                              aria-label="View Employee Profile"
                              className="hover:bg-[#0D9488]/10 text-[#64748B] hover:text-[#0D9488] dark:hover:text-[#14B8A6] rounded-lg h-7 w-7 transition-colors"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleGenerateResetLink(user)}
                              title="Reset Password"
                              aria-label="Reset Password"
                              className="hover:bg-[#0D9488]/10 text-[#64748B] hover:text-[#0D9488] dark:hover:text-[#14B8A6] rounded-lg h-7 w-7 transition-colors"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleOpenDialog(user)}
                              title="Edit User"
                              aria-label="Edit User"
                              className="hover:bg-[#0D9488]/10 text-[#64748B] hover:text-[#0D9488] dark:hover:text-[#14B8A6] rounded-lg h-7 w-7 transition-colors"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleOpenRemoveDialog(user)}
                              title="Remove Employee"
                              aria-label="Remove Employee"
                              className="hover:bg-rose-500/10 text-[#64748B] hover:text-rose-600 dark:hover:text-rose-400 rounded-lg h-7 w-7 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {hasMoreUsers && (
                  <div 
                    ref={usersSentinelRef}
                    className="p-3.5 border-t border-[#DFE8EC] dark:border-[#2A3D48] bg-muted/20 flex flex-col sm:flex-row items-center justify-between gap-2 px-6"
                  >
                    <span className="text-xs text-muted-foreground">
                      Showing {paginatedUsers.length} of {totalUsersCount} staff records
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={loadMoreUsers}
                      className="h-8 text-xs font-semibold px-3.5 rounded-lg border-primary/30 text-primary hover:bg-primary/10 transition-colors"
                    >
                      Load More ({totalUsersCount - paginatedUsers.length} remaining)
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>
      {selectedEmployeeForProfile && (
        <EmployeeProfileDialog
          employee={selectedEmployeeForProfile}
          open={!!selectedEmployeeForProfile}
          onClose={() => setSelectedEmployeeForProfile(null)}
          userProfile={userProfile}
          selectedYear={selectedYear}
        />
      )}

      {/* Webcam Photo Capture Dialog */}
      <Dialog open={cameraOpen} onOpenChange={(open) => { setCameraOpen(open); if (!open) stopCameraStream(); }}>
        <DialogContent className="sm:max-w-md rounded-2xl bg-white dark:bg-[#15232D] border-[#DFE8EC] dark:border-[#2A3D48]">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold flex items-center gap-2">
              <Camera className="h-4 w-4 text-primary" />
              <span>Take Profile Photo</span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {cameraError ? (
              <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-xs text-destructive text-center">
                {cameraError}
              </div>
            ) : (
              <div className="relative aspect-square w-full max-w-[320px] mx-auto rounded-2xl overflow-hidden bg-black border border-border">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCameraOpen(false)}>
                Cancel
              </Button>
              {!cameraError && (
                <Button type="button" onClick={captureCameraPhoto} className="bg-[#0D9488] hover:bg-[#0F766E] text-white">
                  Capture &amp; Upload
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Mandatory Reason Employee Removal Dialog */}
      <Dialog open={!!removeTarget} onOpenChange={(open) => { if (!open) setRemoveTarget(null); }}>
        <DialogContent
          style={{ width: 'calc(100vw - 2rem)', maxWidth: '400px' }}
          className="p-4 sm:p-5 rounded-2xl border border-rose-200/80 dark:border-rose-900/60 bg-white dark:bg-[#15232D] shadow-xl"
        >
          <DialogHeader className="pb-1">
            <DialogTitle className="text-sm font-bold text-rose-600 dark:text-rose-400 flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 shrink-0">
                <Trash2 className="w-3.5 h-3.5" />
              </span>
              <span>Remove Employee</span>
            </DialogTitle>
          </DialogHeader>
          {removeTarget && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-rose-50/80 dark:bg-rose-950/25 border border-rose-200/70 dark:border-rose-800/50">
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">{toIdText(removeTarget.name || removeTarget.username)}</p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {[removeTarget.designation, removeTarget.department].filter(Boolean).join(' · ') || 'Employee'}
                  </p>
                </div>
                <span className="shrink-0 px-2 py-0.5 rounded-md bg-white/80 dark:bg-[#0F1B22] border border-rose-200 dark:border-rose-800/60 font-mono text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  {toIdText(removeTarget.userId || removeTarget.id)}
                </span>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-muted-foreground">Removal Reason <span className="text-rose-500">*</span></Label>
                <Select value={removeReasonPreset} onValueChange={setRemoveReasonPreset}>
                  <SelectTrigger className="h-8 rounded-lg text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Employment terminated">Employment terminated</SelectItem>
                    <SelectItem value="Employee resignation">Employee resignation</SelectItem>
                    <SelectItem value="Duplicate employee account">Duplicate employee account</SelectItem>
                    <SelectItem value="Account created incorrectly">Account created incorrectly</SelectItem>
                    <SelectItem value="Other administrative reason">Other administrative reason</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-muted-foreground">
                  {removeReasonPreset === 'Other administrative reason' ? 'Custom Reason (Required) *' : 'Additional Details (Optional)'}
                </Label>
                <Textarea
                  value={removeCustomReason}
                  onChange={(e) => setRemoveCustomReason(e.target.value)}
                  placeholder="Optional note..."
                  rows={2}
                  className="text-xs rounded-lg min-h-[54px] resize-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
                <Button type="button" variant="outline" size="sm" onClick={() => setRemoveTarget(null)} className="rounded-lg h-8 px-3 text-xs">
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleConfirmRemove}
                  disabled={deleteUser.isPending}
                  className="rounded-lg h-8 px-3.5 text-xs bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                >
                  {deleteUser.isPending ? 'Removing...' : 'Remove'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
