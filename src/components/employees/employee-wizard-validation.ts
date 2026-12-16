interface WizardFields {
  firstNameAr: string;
  lastNameAr: string;
  nationality: string;
  email: string;
  personalEmail: string;
  hireDate: string;
  birthDate: string;
  contractStartDate: string;
  contractEndDate: string;
  contractDurationType: string;
  weeklyWorkDays: number;
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  customAllowances: { amount: number }[];
  customDeductions: { amount: number }[];
}

export function employeeStepError(data: WizardFields, step: number): string {
  const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  switch (step) {
    case 1:
      if (!data.firstNameAr.trim() || !data.lastNameAr.trim()) return "يرجى إدخال الاسم الأول واسم العائلة باللغة العربية";
      if (!data.nationality.trim()) return "يرجى تحديد الجنسية";
      break;
    case 2:
      if (!validEmail(data.email)) return "أدخل بريد عمل صحيحًا مثل name@example.com";
      if (data.personalEmail.trim() && !validEmail(data.personalEmail)) return "راجع صيغة البريد الشخصي";
      break;
    case 3:
      if (!data.hireDate) return "يرجى تحديد تاريخ التعيين";
      if (data.birthDate && data.birthDate >= data.hireDate) return "تاريخ التعيين يجب أن يكون بعد تاريخ الميلاد";
      break;
    case 4:
      if (data.contractDurationType !== "indefinite" && data.contractEndDate && data.contractEndDate < (data.contractStartDate || data.hireDate)) return "تاريخ نهاية العقد يسبق بدايته";
      if (!Number.isInteger(data.weeklyWorkDays) || data.weeklyWorkDays < 1 || data.weeklyWorkDays > 7) return "أيام العمل الأسبوعية يجب أن تكون عددًا صحيحًا من ١ إلى ٧";
      break;
    case 5: {
      const amounts = [data.basicSalary, data.housingAllowance, data.transportAllowance,
        ...data.customAllowances.map(item => item.amount), ...data.customDeductions.map(item => item.amount)];
      if (amounts.some(amount => !Number.isFinite(amount) || amount < 0)) return "راجع مبالغ الرواتب والبدلات والاستقطاعات. أدخل أرقامًا غير سالبة";
      break;
    }
  }
  return "";
}
