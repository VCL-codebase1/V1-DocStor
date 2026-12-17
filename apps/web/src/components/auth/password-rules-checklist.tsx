'use client';

import { CheckCircleFilled, CloseCircleOutlined } from '@ant-design/icons';
import { evaluatePasswordRules } from '@v1-docstor/contracts';

interface PasswordRulesChecklistProps {
  password: string;
}

export function PasswordRulesChecklist({ password }: PasswordRulesChecklistProps) {
  const checks = evaluatePasswordRules(password);

  return (
    <ul className="m-0 list-none space-y-1.5 rounded-lg border border-[#E8E4DD] bg-[#F8F7F4] p-3 text-[12px]">
      {checks.map((item) => (
        <li
          key={item.id}
          className={`flex items-center gap-2 ${
            item.passed ? 'font-medium text-[#15803D]' : 'text-[#5F5F5F]'
          }`}
        >
          {item.passed ? (
            <CheckCircleFilled className="text-[#15803D]" />
          ) : (
            <CloseCircleOutlined className="text-[#9E9890]" />
          )}
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  );
}
