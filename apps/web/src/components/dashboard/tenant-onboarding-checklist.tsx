'use client';

import Link from 'next/link';
import { ApartmentOutlined, FolderOpenOutlined, TeamOutlined } from '@ant-design/icons';
import { Card, Col, Row, Tag } from 'antd';

const ONBOARDING_STEPS = [
  {
    title: '1. Configure subsidiary companies & structure',
    description: 'Add corporate entities, parent companies, and operational branches.',
    href: '/organisation',
    icon: <ApartmentOutlined />,
  },
  {
    title: '2. Invite team members & assign roles',
    description: 'Onboard company stewards, approvers, and department contributors.',
    href: '/administration/users-roles',
    icon: <TeamOutlined />,
  },
  {
    title: '3. Prepare controlled document folders',
    description: 'Organise document categories and register your first governance record.',
    href: '/documents',
    icon: <FolderOpenOutlined />,
  },
];

export function TenantOnboardingChecklist() {
  return (
    <Card
      title="Complete your workspace setup"
      extra={<Tag color="gold">New tenant onboarding</Tag>}
      className="border-[#E8E4DD]"
    >
      <Row gutter={[16, 16]}>
        {ONBOARDING_STEPS.map((step) => (
          <Col key={step.title} xs={24} md={8}>
            <Link
              href={step.href}
              className="flex h-full flex-col justify-between rounded-xl border border-[#E8E4DD] bg-[#FCF9F2] p-4 transition-colors hover:border-[#764E01]"
            >
              <div>
                <div className="mb-2 text-[18px] text-[#764E01]">{step.icon}</div>
                <div className="text-[14px] font-semibold text-[#29251F]">{step.title}</div>
                <div className="mt-1 text-[12.5px] text-[#5F5F5F]">{step.description}</div>
              </div>
              <div className="mt-3 text-[12.5px] font-semibold text-[#764E01]">
                Open section &rarr;
              </div>
            </Link>
          </Col>
        ))}
      </Row>
    </Card>
  );
}
